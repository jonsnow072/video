import { BUNDLED_ASSETS } from '../data/bundledAssets';
import { getMediaBlob, StoredLut } from '../db/localDb';
import { Project, TimelineClip, TimelineTrack } from '../types/project';
import { applyChromaKeyToImageData, applyMaskClipPath } from './chromaMaskEngine';
import {
  applyCustomLutToImageData,
  applyPixelColorAdjustments,
  buildCanvasFilterString,
  resolveEffectiveColorGrade,
} from './colorEngine';
import { evaluateClipAtTime } from './keyframeEngine';

export class MediaElementCache {
  private videos = new Map<string, HTMLVideoElement>();
  private images = new Map<string, HTMLImageElement>();
  private objectUrls = new Map<string, string>();
  private loading = new Map<string, Promise<void>>();
  private luts = new Map<string, StoredLut>();

  public registerLuts(list: StoredLut[]): void {
    this.luts.clear();
    for (const l of list) this.luts.set(l.id, l);
  }

  public getLut(id: string | null): StoredLut | undefined {
    if (!id) return undefined;
    return this.luts.get(id);
  }

  public async ensureMediaLoaded(mediaId: string): Promise<void> {
    if (this.videos.has(mediaId) || this.images.has(mediaId)) return;
    if (this.loading.has(mediaId)) return this.loading.get(mediaId);

    const p = (async () => {
      const stored = await getMediaBlob(mediaId);
      if (!stored) return;
      const url = URL.createObjectURL(stored.blob);
      this.objectUrls.set(mediaId, url);

      if (stored.kind === 'video') {
        const v = document.createElement('video');
        v.muted = true;
        v.playsInline = true;
        v.preload = 'auto';
        v.src = url;
        await new Promise<void>((resolve) => {
          const t = setTimeout(resolve, 3500);
          v.onloadeddata = () => {
            clearTimeout(t);
            resolve();
          };
          v.onerror = () => {
            clearTimeout(t);
            resolve();
          };
        });
        this.videos.set(mediaId, v);
      } else if (stored.kind === 'image') {
        const img = new Image();
        img.src = url;
        await new Promise<void>((resolve) => {
          img.onload = () => resolve();
          img.onerror = () => resolve();
        });
        this.images.set(mediaId, img);
      }
    })();

    this.loading.set(mediaId, p);
    await p;
    this.loading.delete(mediaId);
  }

  public async ensureBundledAssetLoaded(assetId: string): Promise<void> {
    const key = `bundled:${assetId}`;
    if (this.images.has(key)) return;
    if (this.loading.has(key)) return this.loading.get(key);

    const item = BUNDLED_ASSETS.find((a) => a.id === assetId);
    if (!item) return;

    const p = new Promise<void>((resolve) => {
      const blob = new Blob([item.svg], { type: 'image/svg+xml' });
      const url = URL.createObjectURL(blob);
      this.objectUrls.set(key, url);
      const img = new Image();
      img.onload = () => {
        this.images.set(key, img);
        resolve();
      };
      img.onerror = () => resolve();
      img.src = url;
    });
    this.loading.set(key, p);
    await p;
    this.loading.delete(key);
  }

  public async ensureStaticImageUrl(url: string): Promise<HTMLImageElement | null> {
    if (this.images.has(url)) return this.images.get(url)!;
    const img = new Image();
    img.src = url;
    await new Promise<void>((resolve) => {
      img.onload = () => resolve();
      img.onerror = () => resolve();
    });
    this.images.set(url, img);
    return img;
  }

  public getVideo(mediaId: string): HTMLVideoElement | undefined {
    return this.videos.get(mediaId);
  }

  public getImage(mediaIdOrKey: string): HTMLImageElement | undefined {
    return this.images.get(mediaIdOrKey);
  }

  public async syncVideoToTime(video: HTMLVideoElement, targetSec: number, isPlaying: boolean, speed: number): Promise<void> {
    const clamped = Math.max(0, Math.min(Math.max(0.05, video.duration - 0.03), targetSec));
    if (isPlaying && speed > 0) {
      video.playbackRate = Math.max(0.25, Math.min(4, speed));
      if (video.paused) {
        try {
          await video.play();
        } catch {
          // ignore autoplay restriction
        }
      }
      if (Math.abs(video.currentTime - clamped) > 0.28) {
        video.currentTime = clamped;
      }
    } else {
      if (!video.paused) video.pause();
      if (Math.abs(video.currentTime - clamped) > 0.035) {
        video.currentTime = clamped;
        await new Promise<void>((resolve) => {
          const to = setTimeout(resolve, 90);
          video.onseeked = () => {
            clearTimeout(to);
            resolve();
          };
        });
      }
    }
  }

  public pauseAllVideos(): void {
    for (const v of this.videos.values()) {
      if (!v.paused) v.pause();
    }
  }

  public dispose(): void {
    this.pauseAllVideos();
    for (const url of this.objectUrls.values()) {
      URL.revokeObjectURL(url);
    }
    this.videos.clear();
    this.images.clear();
    this.objectUrls.clear();
  }
}

let scratchCanvas: HTMLCanvasElement | null = null;
function getScratchCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  if (!scratchCanvas) scratchCanvas = document.createElement('canvas');
  if (scratchCanvas.width !== w) scratchCanvas.width = w;
  if (scratchCanvas.height !== h) scratchCanvas.height = h;
  const ctx = scratchCanvas.getContext('2d', { willReadFrequently: true })!;
  ctx.clearRect(0, 0, w, h);
  return [scratchCanvas, ctx];
}

function getSourceTimeForClip(clip: TimelineClip, timelineTime: number): number {
  const localT = Math.max(0, timelineTime - clip.startTime);
  if (clip.freezeFrame) {
    return clip.freezeSourceTime ?? clip.sourceStart;
  }
  if (clip.reverse) {
    return Math.max(0, clip.sourceStart + (clip.duration - localT) * clip.speed);
  }
  return clip.sourceStart + localT * clip.speed;
}

function applyTransitionTransform(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  clip: TimelineClip,
  timelineTime: number
): { extraAlpha: number; flashAlpha: number; leakAlpha: number; rgbOffset: number } {
  const tr = clip.transitionIn;
  const localT = timelineTime - clip.startTime;
  if (!tr || tr.type === 'none' || tr.duration <= 0 || localT >= tr.duration) {
    return { extraAlpha: 1, flashAlpha: 0, leakAlpha: 0, rgbOffset: 0 };
  }

  const p = Math.max(0, Math.min(1, localT / tr.duration));
  const ease = 1 - Math.pow(1 - p, 3);
  let extraAlpha = 1;
  let flashAlpha = 0;
  let leakAlpha = 0;
  let rgbOffset = 0;

  switch (tr.type) {
    case 'fade':
    case 'cross_dissolve':
      extraAlpha = ease;
      break;
    case 'zoom':
      ctx.translate(w / 2, h / 2);
      ctx.scale(0.65 + 0.35 * ease, 0.65 + 0.35 * ease);
      ctx.translate(-w / 2, -h / 2);
      extraAlpha = ease;
      break;
    case 'spin':
      ctx.translate(w / 2, h / 2);
      ctx.rotate(((1 - ease) * Math.PI) / 1.5);
      ctx.scale(0.5 + 0.5 * ease, 0.5 + 0.5 * ease);
      ctx.translate(-w / 2, -h / 2);
      extraAlpha = ease;
      break;
    case 'rotate':
      ctx.translate(w / 2, h / 2);
      ctx.rotate(((1 - ease) * Math.PI) / 6);
      ctx.translate(-w / 2, -h / 2);
      extraAlpha = ease;
      break;
    case 'slide_left':
    case 'push':
      ctx.translate((1 - ease) * w, 0);
      break;
    case 'slide_right':
      ctx.translate(-(1 - ease) * w, 0);
      break;
    case 'slide_up':
      ctx.translate(0, (1 - ease) * h);
      break;
    case 'wipe':
      ctx.beginPath();
      ctx.rect(0, 0, w * ease, h);
      ctx.clip();
      break;
    case 'blur':
      ctx.filter = `${ctx.filter === 'none' ? '' : ctx.filter} blur(${((1 - ease) * 18).toFixed(1)}px)`;
      extraAlpha = ease;
      break;
    case 'flash':
      flashAlpha = Math.sin(p * Math.PI) * 0.92;
      break;
    case 'light_leak':
      leakAlpha = Math.sin(p * Math.PI) * 0.85;
      extraAlpha = Math.min(1, p * 1.6);
      break;
    case 'glitch':
    case 'rgb_split':
      rgbOffset = (1 - ease) * 24;
      if (p < 0.7 && Math.floor(p * 20) % 2 === 0) {
        ctx.translate((Math.random() - 0.5) * 28, 0);
      }
      break;
    case 'cube_3d':
      ctx.translate(w / 2, h / 2);
      ctx.scale(Math.max(0.1, ease), 0.85 + 0.15 * ease);
      ctx.translate(-w / 2, -h / 2);
      extraAlpha = ease;
      break;
  }

  return { extraAlpha, flashAlpha, leakAlpha, rgbOffset };
}

function drawVisualSource(
  ctx: CanvasRenderingContext2D,
  source: HTMLVideoElement | HTMLImageElement,
  sw: number,
  sh: number,
  cw: number,
  ch: number,
  crop: TimelineClip['crop']
): void {
  const sx = sw * crop.left;
  const sy = sh * crop.top;
  const sWidth = Math.max(2, sw * (1 - crop.left - crop.right));
  const sHeight = Math.max(2, sh * (1 - crop.top - crop.bottom));

  // Aspect-fit / cover inside project canvas
  const scale = Math.min(cw / sWidth, ch / sHeight);
  const dw = sWidth * scale;
  const dh = sHeight * scale;
  const dx = (cw - dw) / 2;
  const dy = (ch - dh) / 2;

  ctx.drawImage(source, sx, sy, sWidth, sHeight, dx, dy, dw, dh);
}

function applyPostEffectsOverlay(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  clip: TimelineClip,
  timelineTime: number,
  mult: number
): void {
  const grade = resolveEffectiveColorGrade(clip.colorGrade);
  const vignetteStrength = Math.max(
    grade.vignette,
    clip.effects.find((e) => e.enabled && e.type === 'vignette')?.intensity ?? 0
  );
  if (vignetteStrength > 2) {
    const alpha = Math.min(0.88, (vignetteStrength / 100) * 0.82 * mult);
    const rg = ctx.createRadialGradient(w / 2, h / 2, w * 0.25, w / 2, h / 2, Math.max(w, h) * 0.72);
    rg.addColorStop(0, 'rgba(0,0,0,0)');
    rg.addColorStop(1, `rgba(0,0,0,${alpha})`);
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, w, h);
  }

  for (const eff of clip.effects) {
    if (!eff.enabled || eff.intensity <= 0) continue;
    const inten = (eff.intensity / 100) * mult;

    if (eff.type === 'light_leak' || eff.type === 'lens_flare') {
      const grad = ctx.createRadialGradient(w * 0.18, h * 0.2, 8, w * 0.18, h * 0.2, w * 0.65);
      grad.addColorStop(0, `rgba(251, 191, 36, ${0.55 * inten})`);
      grad.addColorStop(0.5, `rgba(234, 88, 12, ${0.22 * inten})`);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    } else if (eff.type === 'vhs') {
      ctx.save();
      ctx.fillStyle = `rgba(255,255,255,${0.06 * inten})`;
      for (let y = 0; y < h; y += 6) {
        ctx.fillRect(0, y, w, 1.5);
      }
      const barY = ((timelineTime * 90) % h);
      ctx.fillStyle = `rgba(255,255,255,${0.12 * inten})`;
      ctx.fillRect(0, barY, w, 14);
      ctx.restore();
    } else if (eff.type === 'glitch') {
      const bands = 5;
      ctx.save();
      for (let b = 0; b < bands; b++) {
        const by = ((Math.sin(timelineTime * 19 + b * 7) * 0.5 + 0.5) * h) % h;
        const bh = 6 + (b % 3) * 8;
        const shift = Math.sin(timelineTime * 43 + b) * 24 * inten;
        ctx.drawImage(ctx.canvas, 0, by, w, bh, shift, by, w, bh);
      }
      ctx.restore();
    } else if (eff.type === 'particles') {
      ctx.save();
      ctx.fillStyle = `rgba(253, 224, 71, ${0.65 * inten})`;
      for (let p = 0; p < 24; p++) {
        const px = ((p * 97 + timelineTime * 35) % w);
        const py = ((p * 53 - timelineTime * (20 + (p % 5) * 8)) % h + h) % h;
        ctx.beginPath();
        ctx.arc(px, py, 1.5 + (p % 3), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    } else if (eff.type === 'rgb_split' || eff.type === 'chromatic_aberration') {
      const offset = 10 * inten;
      ctx.save();
      ctx.globalAlpha = 0.25 * inten;
      ctx.globalCompositeOperation = 'screen';
      ctx.drawImage(ctx.canvas, -offset, 0);
      ctx.drawImage(ctx.canvas, offset, 0);
      ctx.restore();
    } else if (eff.type === 'pixelate' || eff.type === 'mosaic') {
      const factor = Math.max(0.05, 1 - inten * 0.85);
      const pw = Math.max(16, Math.round(w * factor * 0.22));
      const ph = Math.max(12, Math.round(h * factor * 0.22));
      const [sc, sctx] = getScratchCanvas(pw, ph);
      sctx.drawImage(ctx.canvas, 0, 0, pw, ph);
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(sc, 0, 0, w, h);
      ctx.restore();
    } else if (eff.type === 'film_grain' || eff.type === 'noise') {
      ctx.save();
      ctx.fillStyle = `rgba(255,255,255,${0.055 * inten})`;
      for (let n = 0; n < 180; n++) {
        const nx = ((n * 193 + Math.floor(timelineTime * 1000) * 17) % w);
        const ny = ((n * 131 + Math.floor(timelineTime * 1000) * 31) % h);
        ctx.fillRect(nx, ny, 2, 2);
      }
      ctx.restore();
    }
  }
}

function drawTextLayer(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  clip: TimelineClip,
  timelineTime: number
): void {
  const txt = clip.text;
  if (!txt) return;

  const evalState = evaluateClipAtTime(clip, timelineTime);
  const localT = Math.max(0, timelineTime - clip.startTime);
  const animP = txt.animDuration > 0 ? Math.min(1, localT / txt.animDuration) : 1;

  let displayContent = txt.content;
  let animScale = 1;
  let animAlpha = 1;
  let animOffsetY = 0;

  if (txt.animation === 'typewriter') {
    const count = Math.max(1, Math.floor(txt.content.length * animP));
    displayContent = txt.content.slice(0, count);
  } else if (txt.animation === 'word_by_word') {
    const words = txt.content.split(/\s+/);
    const count = Math.max(1, Math.ceil(words.length * animP));
    displayContent = words.slice(0, count).join(' ');
  } else if (txt.animation === 'fade') {
    animAlpha = animP;
  } else if (txt.animation === 'pop') {
    const overshoot = animP < 1 ? 0.6 + 0.45 * Math.sin(animP * Math.PI * 0.7) : 1;
    animScale = overshoot;
    animAlpha = Math.min(1, animP * 1.8);
  } else if (txt.animation === 'slide_up') {
    animOffsetY = (1 - Math.pow(animP, 0.5)) * 45;
    animAlpha = animP;
  }

  ctx.save();
  const cx = w / 2 + (evalState.x / 100) * w;
  const cy = h / 2 + (evalState.y / 100) * h + animOffsetY;
  ctx.translate(cx, cy);
  ctx.rotate((evalState.rotation * Math.PI) / 180);
  ctx.scale(evalState.scale * animScale, evalState.scale * animScale);
  ctx.globalAlpha = Math.max(0, Math.min(1, (evalState.opacity / 100) * animAlpha));

  const fontSize = Math.round(txt.fontSize * (w / 1080));
  ctx.font = `${txt.fontWeight} ${fontSize}px "${txt.fontFamily}", sans-serif`;
  ctx.textAlign = txt.align;
  ctx.textBaseline = 'middle';

  const lines = displayContent.split('\n');
  const lineH = fontSize * txt.lineHeight;
  const totalH = lines.length * lineH;

  if (txt.bgEnabled) {
    let maxW = 0;
    for (const line of lines) {
      maxW = Math.max(maxW, ctx.measureText(line).width);
    }
    const pad = txt.bgPadding * (w / 1080);
    ctx.fillStyle = txt.bgColor;
    ctx.beginPath();
    ctx.roundRect(-maxW / 2 - pad, -totalH / 2 - pad * 0.6, maxW + pad * 2, totalH + pad * 1.2, 8);
    ctx.fill();
  }

  if (txt.shadowEnabled) {
    ctx.shadowColor = txt.shadowColor;
    ctx.shadowBlur = txt.shadowBlur;
    ctx.shadowOffsetY = 4;
  }

  if (txt.gradientEnabled) {
    const grad = ctx.createLinearGradient(0, -totalH / 2, 0, totalH / 2);
    grad.addColorStop(0, txt.color);
    grad.addColorStop(1, txt.gradientColorEnd);
    ctx.fillStyle = grad;
  } else {
    ctx.fillStyle = txt.color;
  }

  lines.forEach((line, idx) => {
    const ly = -totalH / 2 + (idx + 0.5) * lineH;
    if (txt.outlineEnabled && txt.outlineWidth > 0) {
      ctx.strokeStyle = txt.outlineColor;
      ctx.lineWidth = txt.outlineWidth * (w / 1080);
      ctx.lineJoin = 'round';
      ctx.strokeText(line, 0, ly);
    }
    ctx.fillText(line, 0, ly);
  });

  ctx.restore();
}

function drawSubtitleLayer(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  clip: TimelineClip,
  timelineTime: number
): void {
  const cues = clip.subtitleCues;
  if (!cues || cues.length === 0) return;
  const localT = timelineTime - clip.startTime;
  const activeCue = cues.find((c) => localT >= c.start && localT <= c.end);
  if (!activeCue) return;

  const txt = clip.text;
  const fontSize = Math.round(((txt?.fontSize ?? 42) * 0.72) * (w / 1080));
  ctx.save();
  ctx.font = `600 ${fontSize}px "${txt?.fontFamily ?? 'Plus Jakarta Sans'}", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const words = activeCue.text.split(/\s+/);
  const cueProgress = (localT - activeCue.start) / Math.max(0.1, activeCue.end - activeCue.start);
  const activeWordIdx = Math.min(words.length - 1, Math.floor(cueProgress * words.length));

  const y = h * 0.84;
  const fullW = ctx.measureText(activeCue.text).width;
  const padX = 24 * (w / 1080);
  const padY = 12 * (w / 1080);

  ctx.fillStyle = 'rgba(11, 13, 16, 0.78)';
  ctx.beginPath();
  ctx.roundRect(w / 2 - fullW / 2 - padX, y - fontSize / 2 - padY, fullW + padX * 2, fontSize + padY * 2, 10);
  ctx.fill();

  if (clip.karaokeHighlight) {
    let cursorX = w / 2 - fullW / 2;
    ctx.textAlign = 'left';
    words.forEach((word, idx) => {
      const token = idx < words.length - 1 ? `${word} ` : word;
      ctx.fillStyle = idx <= activeWordIdx ? '#FBBF24' : '#F4F5F7';
      ctx.fillText(token, cursorX, y);
      cursorX += ctx.measureText(token).width;
    });
  } else {
    ctx.fillStyle = txt?.color ?? '#FFFFFF';
    ctx.fillText(activeCue.text, w / 2, y);
  }
  ctx.restore();
}

export async function renderFrameToCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  project: Project,
  timelineTime: number,
  cache: MediaElementCache,
  isPlaying: boolean,
  options?: { beforeAfterSplit?: boolean }
): Promise<void> {
  // 1. Background
  ctx.save();
  ctx.fillStyle = project.background.mode === 'solid' ? project.background.color : '#07090C';
  ctx.fillRect(0, 0, width, height);

  if (project.background.mode === 'image' && project.background.imageMediaId) {
    await cache.ensureMediaLoaded(project.background.imageMediaId);
    const bgImg = cache.getImage(project.background.imageMediaId);
    if (bgImg) {
      ctx.drawImage(bgImg, 0, 0, width, height);
    }
  }
  ctx.restore();

  // 2. Sort visible tracks bottom-to-top (primary video first, overlays/text/stickers on top)
  const sortedTracks = [...project.tracks]
    .filter((t) => t.visible && t.type !== 'audio')
    .sort((a, b) => a.order - b.order);

  const trackById = new Map<string, TimelineTrack>(sortedTracks.map((t) => [t.id, t]));

  // Active clips ordered by track order
  const activeClips = project.clips
    .filter((c) => {
      if (c.type === 'audio') return false;
      if (!trackById.has(c.trackId)) return false;
      return timelineTime >= c.startTime && timelineTime <= c.startTime + c.duration;
    })
    .sort((a, b) => (trackById.get(a.trackId)?.order ?? 0) - (trackById.get(b.trackId)?.order ?? 0));

  for (const clip of activeClips) {
    if (clip.type === 'adjustment') {
      // Adjustment layer applies global color/vignette/effects to canvas so far
      applyPostEffectsOverlay(ctx, width, height, clip, timelineTime, 1);
      continue;
    }

    if (clip.type === 'text') {
      drawTextLayer(ctx, width, height, clip, timelineTime);
      continue;
    }

    if (clip.type === 'subtitle') {
      drawSubtitleLayer(ctx, width, height, clip, timelineTime);
      continue;
    }

    let sourceEl: HTMLVideoElement | HTMLImageElement | undefined;
    if (clip.type === 'sticker' && clip.bundledAssetId) {
      await cache.ensureBundledAssetLoaded(clip.bundledAssetId);
      sourceEl = cache.getImage(`bundled:${clip.bundledAssetId}`);
    } else if (clip.mediaId) {
      await cache.ensureMediaLoaded(clip.mediaId);
      sourceEl = clip.type === 'video' ? cache.getVideo(clip.mediaId) : cache.getImage(clip.mediaId);
    }

    if (!sourceEl) continue;

    if (sourceEl instanceof HTMLVideoElement) {
      const srcTime = getSourceTimeForClip(clip, timelineTime);
      await cache.syncVideoToTime(sourceEl, srcTime, isPlaying && !clip.reverse && !clip.freezeFrame, clip.speed);
    }

    const sw = sourceEl instanceof HTMLVideoElement ? sourceEl.videoWidth : sourceEl.naturalWidth;
    const sh = sourceEl instanceof HTMLVideoElement ? sourceEl.videoHeight : sourceEl.naturalHeight;
    if (sw <= 0 || sh <= 0) continue;

    const evalState = evaluateClipAtTime(clip, timelineTime);

    // Optional blurred background fill if project background mode === 'blur'
    if (project.background.mode === 'blur' && clip.type !== 'sticker') {
      ctx.save();
      ctx.filter = `blur(${Math.max(8, project.background.blurAmount)}px) brightness(0.65)`;
      const coverScale = Math.max(width / sw, height / sh);
      const bw = sw * coverScale;
      const bh = sh * coverScale;
      ctx.drawImage(sourceEl, (width - bw) / 2, (height - bh) / 2, bw, bh);
      ctx.restore();
    }

    // Draw clip into scratch buffer so pixel effects (Chroma Key, LUTs, Color Wheels) & Masking are isolated
    const [sc, sctx] = getScratchCanvas(width, height);
    sctx.save();

    const blurEffect = clip.effects.find((e) => e.enabled && (e.type === 'gaussian_blur' || e.type === 'motion_blur'));
    const extraBlur = evalState.blur + (blurEffect ? (blurEffect.intensity / 100) * 16 * evalState.effectIntensityMultiplier : 0);

    if (!options?.beforeAfterSplit) {
      sctx.filter = buildCanvasFilterString(clip.colorGrade, extraBlur);
    }

    const masked = applyMaskClipPath(sctx, width, height, clip.mask, evalState.maskScale);

    // Transform
    sctx.translate(width / 2 + (evalState.x / 100) * width, height / 2 + (evalState.y / 100) * height);
    sctx.rotate((evalState.rotation * Math.PI) / 180);
    sctx.scale(
      evalState.scale * (clip.transform.flipH ? -1 : 1),
      evalState.scale * (clip.transform.flipV ? -1 : 1)
    );
    sctx.translate(-width / 2, -height / 2);

    drawVisualSource(sctx, sourceEl, sw, sh, width, height, clip.crop);

    if (masked) sctx.restore();
    sctx.restore();

    // Per-pixel Chroma Key or Custom LUT / Color Wheels (only when enabled to stay ultra-fast)
    const customLut = cache.getLut(clip.colorGrade.lutId);
    const needsPixelPass =
      clip.chromaKey.enabled ||
      Boolean(customLut) ||
      Math.abs(clip.colorGrade.temperature) > 2 ||
      Math.abs(clip.colorGrade.tint) > 2 ||
      Math.abs(clip.colorGrade.highlights) > 2 ||
      Math.abs(clip.colorGrade.shadows) > 2 ||
      Math.abs(clip.colorGrade.wheelLift.r) > 2 ||
      Math.abs(clip.colorGrade.wheelGain.r) > 2;

    if (needsPixelPass && !options?.beforeAfterSplit) {
      const imgData = sctx.getImageData(0, 0, width, height);
      if (clip.chromaKey.enabled) {
        applyChromaKeyToImageData(imgData, clip.chromaKey);
      }
      applyPixelColorAdjustments(imgData, clip.colorGrade);
      if (customLut) {
        applyCustomLutToImageData(imgData, customLut, clip.colorGrade.lutIntensity);
      }
      sctx.putImageData(imgData, 0, 0);
    }

    // Apply Post Effects onto scratch buffer
    if (!options?.beforeAfterSplit) {
      applyPostEffectsOverlay(sctx, width, height, clip, timelineTime, evalState.effectIntensityMultiplier);
    }

    // Composite scratch buffer onto main canvas with transition & opacity
    ctx.save();
    const trState = applyTransitionTransform(ctx, width, height, clip, timelineTime);
    ctx.globalAlpha = Math.max(0, Math.min(1, (evalState.opacity / 100) * trState.extraAlpha));
    ctx.globalCompositeOperation = clip.transform.blendMode;
    ctx.drawImage(sc, 0, 0);

    if (trState.flashAlpha > 0.01) {
      ctx.fillStyle = `rgba(255,255,255,${trState.flashAlpha})`;
      ctx.fillRect(0, 0, width, height);
    }
    if (trState.leakAlpha > 0.01) {
      const lg = ctx.createLinearGradient(0, 0, width, height);
      lg.addColorStop(0, `rgba(245, 158, 11, ${trState.leakAlpha})`);
      lg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = lg;
      ctx.fillRect(0, 0, width, height);
    }
    ctx.restore();

    // If Before/After split is active, draw right half with original ungraded source
    if (options?.beforeAfterSplit) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, width / 2, height);
      ctx.clip();
      ctx.fillStyle = '#07090C';
      ctx.fillRect(0, 0, width / 2, height);
      drawVisualSource(ctx, sourceEl, sw, sh, width, height, clip.crop);
      ctx.restore();
    }
  }

  if (options?.beforeAfterSplit) {
    ctx.save();
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(width / 2, 0);
    ctx.lineTo(width / 2, height);
    ctx.stroke();
    ctx.restore();
  }
}
