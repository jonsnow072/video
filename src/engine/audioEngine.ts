import { getMediaBlob, saveMediaBlob, StoredMediaBlob } from '../db/localDb';
import { MediaAssetRef, TimelineClip, TimelineTrack } from '../types/project';
import { evaluateClipAtTime } from './keyframeEngine';

export async function extractAudioWaveform(blob: Blob, buckets = 96): Promise<number[]> {
  try {
    const arrayBuf = await blob.arrayBuffer();
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
    const ch = decoded.getChannelData(0);
    const step = Math.max(1, Math.floor(ch.length / buckets));
    const peaks: number[] = [];
    for (let i = 0; i < buckets; i++) {
      let max = 0;
      const start = i * step;
      const end = Math.min(ch.length, start + step);
      for (let j = start; j < end; j += Math.max(1, Math.floor((end - start) / 40))) {
        const v = Math.abs(ch[j]);
        if (v > max) max = v;
      }
      peaks.push(Math.min(1, max));
    }
    await ctx.close();
    return peaks;
  } catch {
    return Array.from({ length: buckets }, (_, i) => 0.18 + Math.abs(Math.sin(i * 0.45)) * 0.45);
  }
}

export async function probeMediaFile(file: File): Promise<{
  stored: StoredMediaBlob;
  ref: MediaAssetRef;
}> {
  const id = `media_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const mime = file.type || '';
  const lower = file.name.toLowerCase();

  if (mime.startsWith('video/') || /\.(mp4|mov|webm|mkv|m4v)$/i.test(lower)) {
    const url = URL.createObjectURL(file);
    try {
      const video = document.createElement('video');
      video.preload = 'metadata';
      video.muted = true;
      video.playsInline = true;
      video.src = url;

      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Video metadata timeout')), 8000);
        video.onloadeddata = () => {
          clearTimeout(timeout);
          resolve();
        };
        video.onerror = () => {
          clearTimeout(timeout);
          reject(new Error('Unsupported video codec or corrupted file'));
        };
      });

      const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 5;
      const width = video.videoWidth || 1280;
      const height = video.videoHeight || 720;

      // Capture thumbnail frame
      video.currentTime = Math.min(0.4, duration * 0.2);
      await new Promise<void>((resolve) => {
        const t = setTimeout(resolve, 600);
        video.onseeked = () => {
          clearTimeout(t);
          resolve();
        };
      });

      const thumbCanvas = document.createElement('canvas');
      thumbCanvas.width = 240;
      thumbCanvas.height = Math.round((240 * height) / Math.max(1, width));
      const tctx = thumbCanvas.getContext('2d');
      tctx?.drawImage(video, 0, 0, thumbCanvas.width, thumbCanvas.height);
      const thumbnailDataUrl = thumbCanvas.toDataURL('image/jpeg', 0.72);
      const waveform = await extractAudioWaveform(file, 80);

      const stored: StoredMediaBlob = {
        id,
        name: file.name,
        kind: 'video',
        mimeType: mime || 'video/mp4',
        size: file.size,
        duration,
        width,
        height,
        blob: file,
        thumbnailDataUrl,
        waveform,
        createdAt: Date.now(),
      };
      await saveMediaBlob(stored);

      return {
        stored,
        ref: {
          id,
          name: file.name,
          kind: 'video',
          mimeType: stored.mimeType,
          size: file.size,
          duration,
          width,
          height,
          thumbnailDataUrl,
          waveform,
          createdAt: stored.createdAt,
        },
      };
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  if (mime.startsWith('audio/') || /\.(mp3|wav|ogg|aac|m4a|flac)$/i.test(lower)) {
    const url = URL.createObjectURL(file);
    try {
      const audio = document.createElement('audio');
      audio.preload = 'metadata';
      audio.src = url;
      await new Promise<void>((resolve, reject) => {
        const t = setTimeout(() => resolve(), 4000);
        audio.onloadedmetadata = () => {
          clearTimeout(t);
          resolve();
        };
        audio.onerror = () => {
          clearTimeout(t);
          reject(new Error('Unsupported audio format'));
        };
      });
      const duration = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 10;
      const waveform = await extractAudioWaveform(file, 96);
      const stored: StoredMediaBlob = {
        id,
        name: file.name,
        kind: 'audio',
        mimeType: mime || 'audio/mpeg',
        size: file.size,
        duration,
        width: 0,
        height: 0,
        blob: file,
        waveform,
        createdAt: Date.now(),
      };
      await saveMediaBlob(stored);
      return {
        stored,
        ref: {
          id,
          name: file.name,
          kind: 'audio',
          mimeType: stored.mimeType,
          size: file.size,
          duration,
          width: 0,
          height: 0,
          waveform,
          createdAt: stored.createdAt,
        },
      };
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  // Image
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Unsupported image format'));
    });

    const thumbCanvas = document.createElement('canvas');
    thumbCanvas.width = 240;
    thumbCanvas.height = Math.round((240 * img.naturalHeight) / Math.max(1, img.naturalWidth));
    const tctx = thumbCanvas.getContext('2d');
    tctx?.drawImage(img, 0, 0, thumbCanvas.width, thumbCanvas.height);
    const thumbnailDataUrl = thumbCanvas.toDataURL('image/jpeg', 0.76);

    const stored: StoredMediaBlob = {
      id,
      name: file.name,
      kind: 'image',
      mimeType: mime || 'image/png',
      size: file.size,
      duration: 5,
      width: img.naturalWidth,
      height: img.naturalHeight,
      blob: file,
      thumbnailDataUrl,
      createdAt: Date.now(),
    };
    await saveMediaBlob(stored);

    return {
      stored,
      ref: {
        id,
        name: file.name,
        kind: 'image',
        mimeType: stored.mimeType,
        size: file.size,
        duration: 5,
        width: img.naturalWidth,
        height: img.naturalHeight,
        thumbnailDataUrl,
        createdAt: stored.createdAt,
      },
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function generateLocalSfxWav(
  preset: 'whoosh' | 'pop' | 'boom' | 'shutter' | 'chime' | 'riser'
): Promise<{ stored: StoredMediaBlob; ref: MediaAssetRef }> {
  const sampleRate = 44100;
  const duration = preset === 'riser' || preset === 'boom' ? 2.2 : preset === 'whoosh' ? 1.1 : 0.65;
  const offline = new OfflineAudioContext(1, Math.floor(sampleRate * duration), sampleRate);

  if (preset === 'whoosh') {
    const buf = offline.createBuffer(1, offline.length, sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const src = offline.createBufferSource();
    src.buffer = buf;
    const filter = offline.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 2.4;
    filter.frequency.setValueAtTime(180, 0);
    filter.frequency.exponentialRampToValueAtTime(2200, duration * 0.45);
    filter.frequency.exponentialRampToValueAtTime(220, duration);
    const gain = offline.createGain();
    gain.gain.setValueAtTime(0.01, 0);
    gain.gain.linearRampToValueAtTime(0.65, duration * 0.4);
    gain.gain.exponentialRampToValueAtTime(0.001, duration);
    src.connect(filter).connect(gain).connect(offline.destination);
    src.start();
  } else if (preset === 'boom') {
    const osc = offline.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(130, 0);
    osc.frequency.exponentialRampToValueAtTime(34, duration * 0.85);
    const gain = offline.createGain();
    gain.gain.setValueAtTime(0.95, 0);
    gain.gain.exponentialRampToValueAtTime(0.001, duration);
    osc.connect(gain).connect(offline.destination);
    osc.start();
  } else if (preset === 'pop') {
    const osc = offline.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, 0);
    osc.frequency.exponentialRampToValueAtTime(140, 0.14);
    const gain = offline.createGain();
    gain.gain.setValueAtTime(0.8, 0);
    gain.gain.exponentialRampToValueAtTime(0.001, 0.16);
    osc.connect(gain).connect(offline.destination);
    osc.start();
  } else if (preset === 'shutter') {
    const buf = offline.createBuffer(1, Math.floor(sampleRate * 0.12), sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / 600);
    const src = offline.createBufferSource();
    src.buffer = buf;
    const hp = offline.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1800;
    src.connect(hp).connect(offline.destination);
    src.start();
  } else if (preset === 'chime') {
    [523.25, 659.25, 783.99].forEach((freq, idx) => {
      const osc = offline.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const gain = offline.createGain();
      gain.gain.setValueAtTime(0.001, idx * 0.06);
      gain.gain.linearRampToValueAtTime(0.32, idx * 0.06 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, duration);
      osc.connect(gain).connect(offline.destination);
      osc.start(idx * 0.06);
    });
  } else {
    const osc = offline.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(110, 0);
    osc.frequency.exponentialRampToValueAtTime(880, duration);
    const lp = offline.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(300, 0);
    lp.frequency.exponentialRampToValueAtTime(3600, duration);
    const gain = offline.createGain();
    gain.gain.setValueAtTime(0.01, 0);
    gain.gain.linearRampToValueAtTime(0.45, duration * 0.92);
    gain.gain.linearRampToValueAtTime(0.001, duration);
    osc.connect(lp).connect(gain).connect(offline.destination);
    osc.start();
  }

  const rendered = await offline.startRendering();
  const wavBlob = audioBufferToWavBlob(rendered);
  const fileName = `SFX_${preset.toUpperCase()}.wav`;
  const file = new File([wavBlob], fileName, { type: 'audio/wav' });
  return probeMediaFile(file);
}

export function audioBufferToWavBlob(buffer: AudioBuffer): Blob {
  const numCh = buffer.numberOfChannels;
  const len = buffer.length * numCh * 2 + 44;
  const out = new ArrayBuffer(len);
  const view = new DataView(out);
  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, len - 8, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numCh, true);
  view.setUint32(24, buffer.sampleRate, true);
  view.setUint32(28, buffer.sampleRate * numCh * 2, true);
  view.setUint16(32, numCh * 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, len - 44, true);

  let offset = 44;
  for (let i = 0; i < buffer.length; i++) {
    for (let c = 0; c < numCh; c++) {
      const sample = Math.max(-1, Math.min(1, buffer.getChannelData(c)[i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }
  return new Blob([out], { type: 'audio/wav' });
}

export async function generateSampleVideoClip(
  name = 'Sample_Motion_Clip.webm',
  durationSec = 5
): Promise<{ stored: StoredMediaBlob; ref: MediaAssetRef }> {
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 720;
  const ctx = canvas.getContext('2d')!;
  const stream = canvas.captureStream(30);
  const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
    ? 'video/webm;codecs=vp9'
    : 'video/webm';
  const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 2_500_000 });
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  const done = new Promise<Blob>((resolve) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mime }));
  });

  recorder.start();
  const totalFrames = durationSec * 30;
  for (let f = 0; f < totalFrames; f++) {
    const t = f / totalFrames;
    const grad = ctx.createLinearGradient(0, 0, 1280, 720);
    grad.addColorStop(0, `hsl(${Math.round(215 + t * 35)}, 35%, 12%)`);
    grad.addColorStop(1, `hsl(${Math.round(28 + t * 18)}, 68%, 18%)`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1280, 720);

    // Horizon & animated geometric cinema ribbons
    for (let i = 0; i < 6; i++) {
      const y = 180 + i * 75 + Math.sin(t * Math.PI * 2 + i) * 28;
      ctx.strokeStyle = i === 2 ? 'rgba(245, 158, 11, 0.72)' : 'rgba(255,255,255,0.14)';
      ctx.lineWidth = i === 2 ? 4 : 2;
      ctx.beginPath();
      for (let x = 0; x <= 1280; x += 32) {
        const wy = y + Math.sin(x * 0.005 + t * Math.PI * 4 + i * 0.8) * 32;
        if (x === 0) ctx.moveTo(x, wy);
        else ctx.lineTo(x, wy);
      }
      ctx.stroke();
    }

    // Moving luminous orb
    const ox = 220 + t * 840;
    const oy = 360 + Math.sin(t * Math.PI * 3) * 110;
    const rg = ctx.createRadialGradient(ox, oy, 8, ox, oy, 160);
    rg.addColorStop(0, 'rgba(251, 191, 36, 0.92)');
    rg.addColorStop(0.5, 'rgba(245, 158, 11, 0.25)');
    rg.addColorStop(1, 'rgba(245, 158, 11, 0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(ox, oy, 160, 0, Math.PI * 2);
    ctx.fill();

    await new Promise((r) => setTimeout(r, 1000 / 60));
  }

  recorder.stop();
  const blob = await done;
  const file = new File([blob], name, { type: mime });
  return probeMediaFile(file);
}

/**
 * Real-time Web Audio API Multi-Track DSP Mixer
 */
export class TimelineAudioMixer {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private exportDest: MediaStreamAudioDestinationNode | null = null;
  private bufferCache = new Map<string, AudioBuffer>();
  private activeNodes: Array<{
    clipId: string;
    source: AudioBufferSourceNode;
    gain: GainNode;
    pan: StereoPannerNode;
    bass: BiquadFilterNode;
    mid: BiquadFilterNode;
    treble: BiquadFilterNode;
  }> = [];
  private impulseBuffer: AudioBuffer | null = null;

  public ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public getExportStream(): MediaStream | null {
    const ctx = this.ensureContext();
    if (!this.exportDest) {
      this.exportDest = ctx.createMediaStreamDestination();
      this.masterGain?.connect(this.exportDest);
    }
    return this.exportDest.stream;
  }

  public disconnectExportStream(): void {
    if (this.exportDest && this.masterGain) {
      try {
        this.masterGain.disconnect(this.exportDest);
      } catch {
        // ignore
      }
      this.exportDest = null;
    }
  }

  private getReverbImpulse(ctx: AudioContext): AudioBuffer {
    if (this.impulseBuffer && this.impulseBuffer.sampleRate === ctx.sampleRate) {
      return this.impulseBuffer;
    }
    const len = Math.floor(ctx.sampleRate * 1.4);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.4);
      }
    }
    this.impulseBuffer = buf;
    return buf;
  }

  public async preloadClipAudio(mediaId: string): Promise<AudioBuffer | null> {
    if (this.bufferCache.has(mediaId)) return this.bufferCache.get(mediaId)!;
    const stored = await getMediaBlob(mediaId);
    if (!stored) return null;
    try {
      const ctx = this.ensureContext();
      const ab = await stored.blob.arrayBuffer();
      const decoded = await ctx.decodeAudioData(ab.slice(0));
      this.bufferCache.set(mediaId, decoded);
      return decoded;
    } catch {
      return null;
    }
  }

  public stopAll(): void {
    for (const node of this.activeNodes) {
      try {
        node.source.stop();
        node.source.disconnect();
      } catch {
        // already stopped
      }
    }
    this.activeNodes = [];
  }

  public async startPlayback(
    clips: TimelineClip[],
    tracks: TimelineTrack[],
    timelineTime: number,
    muteSpeakers = false
  ): Promise<void> {
    this.stopAll();
    const ctx = this.ensureContext();
    if (this.masterGain) {
      this.masterGain.gain.value = muteSpeakers ? 0 : 1;
    }

    const anySolo = tracks.some((t) => t.solo);
    const playableClips = clips.filter((c) => {
      if (!c.mediaId) return false;
      if (c.type !== 'audio' && c.type !== 'video') return false;
      if (c.audio.muted || c.freezeFrame) return false;
      const track = tracks.find((t) => t.id === c.trackId);
      if (!track || track.muted) return false;
      if (anySolo && !track.solo) return false;
      return c.startTime + c.duration > timelineTime;
    });

    for (const clip of playableClips) {
      const buf = await this.preloadClipAudio(clip.mediaId!);
      if (!buf) continue;

      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = Math.max(0.25, Math.min(4, clip.speed * clip.audio.pitch));

      const bass = ctx.createBiquadFilter();
      bass.type = 'lowshelf';
      bass.frequency.value = 180;
      bass.gain.value = clip.audio.eqBass;

      const mid = ctx.createBiquadFilter();
      mid.type = 'peaking';
      mid.frequency.value = 1000;
      mid.gain.value = clip.audio.eqMid;

      const treble = ctx.createBiquadFilter();
      treble.type = 'highshelf';
      treble.frequency.value = 4200;
      treble.gain.value = clip.audio.eqTreble + (clip.audio.voiceEnhance ? 4.5 : 0);

      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = clip.audio.voiceEnhance || clip.audio.noiseReduction > 20 ? 110 : 20;

      const pan = ctx.createStereoPanner();
      pan.pan.value = Math.max(-1, Math.min(1, clip.audio.pan));

      const gain = ctx.createGain();
      const now = ctx.currentTime;
      const delaySec = Math.max(0, clip.startTime - timelineTime);
      const offsetIntoClip = Math.max(0, timelineTime - clip.startTime);
      const sourceOffset = Math.max(
        0,
        Math.min(buf.duration - 0.05, clip.sourceStart + offsetIntoClip * clip.speed)
      );
      const remainingTimeline = clip.duration - offsetIntoClip;

      const evaluated = evaluateClipAtTime(clip, timelineTime);
      const targetGain = Math.max(0, Math.min(2, evaluated.volume / 100));

      gain.gain.setValueAtTime(targetGain, now + delaySec);

      // Apply fade-in / fade-out envelopes
      if (clip.audio.fadeIn > 0 && offsetIntoClip < clip.audio.fadeIn) {
        const fadeStartGain = (offsetIntoClip / clip.audio.fadeIn) * targetGain;
        gain.gain.setValueAtTime(fadeStartGain, now + delaySec);
        gain.gain.linearRampToValueAtTime(targetGain, now + delaySec + (clip.audio.fadeIn - offsetIntoClip));
      }
      if (clip.audio.fadeOut > 0 && remainingTimeline > 0) {
        const fadeOutStart = Math.max(0, remainingTimeline - clip.audio.fadeOut);
        gain.gain.setValueAtTime(targetGain, now + delaySec + fadeOutStart);
        gain.gain.linearRampToValueAtTime(0.0001, now + delaySec + remainingTimeline);
      }

      src.connect(hp).connect(bass).connect(mid).connect(treble).connect(pan).connect(gain);
      gain.connect(this.masterGain!);

      // Optional Echo
      if (clip.audio.echo > 5) {
        const delayNode = ctx.createDelay(1.0);
        delayNode.delayTime.value = 0.28;
        const echoGain = ctx.createGain();
        echoGain.gain.value = (clip.audio.echo / 100) * 0.45;
        gain.connect(delayNode).connect(echoGain).connect(this.masterGain!);
      }

      // Optional Reverb
      if (clip.audio.reverb > 5) {
        const conv = ctx.createConvolver();
        conv.buffer = this.getReverbImpulse(ctx);
        const revGain = ctx.createGain();
        revGain.gain.value = (clip.audio.reverb / 100) * 0.5;
        gain.connect(conv).connect(revGain).connect(this.masterGain!);
      }

      src.start(now + delaySec, sourceOffset, remainingTimeline * clip.speed);
      this.activeNodes.push({ clipId: clip.id, source: src, gain, pan, bass, mid, treble });
    }
  }

  public dispose(): void {
    this.stopAll();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
