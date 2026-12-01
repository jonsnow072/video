import { getMediaBlob } from '../db/localDb';
import { Keyframe, TimelineClip, TimelineMarker } from '../types/project';

export interface SilenceSegment {
  start: number;
  end: number;
  duration: number;
}

/**
 * 100% On-device Silence Detection using local PCM RMS amplitude analysis.
 */
export async function detectSilencesOnClip(
  clip: TimelineClip,
  thresholdDb = -36,
  minSilenceSec = 0.45
): Promise<SilenceSegment[]> {
  if (!clip.mediaId) return [];
  const stored = await getMediaBlob(clip.mediaId);
  if (!stored) return [];

  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    const buf = await stored.blob.arrayBuffer();
    const decoded = await ctx.decodeAudioData(buf.slice(0));
    const data = decoded.getChannelData(0);
    const sr = decoded.sampleRate;
    const windowSize = Math.floor(sr * 0.05); // 50ms windows
    const ampThreshold = Math.pow(10, thresholdDb / 20);

    const silences: SilenceSegment[] = [];
    let silenceStart: number | null = null;

    const startSample = Math.floor(clip.sourceStart * sr);
    const endSample = Math.min(data.length, Math.floor((clip.sourceStart + clip.duration * clip.speed) * sr));

    for (let i = startSample; i < endSample; i += windowSize) {
      let sumSq = 0;
      const limit = Math.min(endSample, i + windowSize);
      for (let j = i; j < limit; j++) {
        sumSq += data[j] * data[j];
      }
      const rms = Math.sqrt(sumSq / Math.max(1, limit - i));
      const timelineT = clip.startTime + (i - startSample) / sr / clip.speed;

      if (rms < ampThreshold) {
        if (silenceStart === null) silenceStart = timelineT;
      } else if (silenceStart !== null) {
        const dur = timelineT - silenceStart;
        if (dur >= minSilenceSec) {
          silences.push({ start: silenceStart, end: timelineT, duration: dur });
        }
        silenceStart = null;
      }
    }

    if (silenceStart !== null) {
      const endT = clip.startTime + clip.duration;
      if (endT - silenceStart >= minSilenceSec) {
        silences.push({ start: silenceStart, end: endT, duration: endT - silenceStart });
      }
    }

    return silences;
  } finally {
    await ctx.close();
  }
}

/**
 * 100% On-device Beat / Transient Detection using spectral energy flux.
 */
export async function detectAudioBeats(clip: TimelineClip, sensitivity = 0.65): Promise<TimelineMarker[]> {
  if (!clip.mediaId) return [];
  const stored = await getMediaBlob(clip.mediaId);
  if (!stored) return [];

  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    const ab = await stored.blob.arrayBuffer();
    const decoded = await ctx.decodeAudioData(ab.slice(0));
    const data = decoded.getChannelData(0);
    const sr = decoded.sampleRate;
    const hop = Math.floor(sr * 0.04);

    const energies: number[] = [];
    for (let i = 0; i < data.length; i += hop) {
      let e = 0;
      const lim = Math.min(data.length, i + hop);
      for (let j = i; j < lim; j++) e += data[j] * data[j];
      energies.push(e / Math.max(1, lim - i));
    }

    const avgEnergy = energies.reduce((a, b) => a + b, 0) / Math.max(1, energies.length);
    const threshold = avgEnergy * (2.6 - sensitivity * 1.4);

    const markers: TimelineMarker[] = [];
    let lastBeatT = -1;
    for (let idx = 1; idx < energies.length; idx++) {
      const t = clip.startTime + (idx * hop) / sr / clip.speed;
      if (t > clip.startTime + clip.duration) break;
      if (energies[idx] > threshold && energies[idx] > energies[idx - 1] * 1.35 && t - lastBeatT >= 0.28) {
        lastBeatT = t;
        markers.push({
          id: `beat_${Date.now()}_${markers.length}`,
          time: Number(t.toFixed(2)),
          label: `Beat ${markers.length + 1}`,
          kind: 'beat',
        });
      }
    }
    return markers;
  } finally {
    await ctx.close();
  }
}

/**
 * 100% On-device Scene Cut Detection via canvas luminance histogram delta.
 */
export async function detectSceneCutsOnClip(clip: TimelineClip): Promise<TimelineMarker[]> {
  if (!clip.mediaId || clip.type !== 'video') return [];
  const stored = await getMediaBlob(clip.mediaId);
  if (!stored) return [];

  const url = URL.createObjectURL(stored.blob);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.src = url;

  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadeddata = () => resolve();
      video.onerror = () => reject(new Error('Failed to decode video for scene detection'));
    });

    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 36;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;

    let prevHist: number[] | null = null;
    const markers: TimelineMarker[] = [];
    const step = Math.max(0.35, clip.duration / 18);

    for (let localT = 0; localT < clip.duration; localT += step) {
      const targetSrcT = clip.sourceStart + localT * clip.speed;
      video.currentTime = Math.min(video.duration - 0.05, Math.max(0, targetSrcT));
      await new Promise<void>((r) => {
        const to = setTimeout(r, 260);
        video.onseeked = () => {
          clearTimeout(to);
          r();
        };
      });

      ctx.drawImage(video, 0, 0, 64, 36);
      const px = ctx.getImageData(0, 0, 64, 36).data;
      const hist = new Array<number>(16).fill(0);
      for (let i = 0; i < px.length; i += 4) {
        const lum = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
        const bin = Math.min(15, Math.floor(lum / 16));
        hist[bin]++;
      }

      if (prevHist) {
        let diff = 0;
        for (let b = 0; b < 16; b++) diff += Math.abs(hist[b] - prevHist[b]);
        const normalizedDiff = diff / (64 * 36 * 2);
        if (normalizedDiff > 0.24) {
          markers.push({
            id: `scene_${Date.now()}_${markers.length}`,
            time: Number((clip.startTime + localT).toFixed(2)),
            label: `Scene Cut ${markers.length + 1}`,
            kind: 'scene',
          });
        }
      }
      prevHist = hist;
    }

    return markers;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * 100% On-device Auto-Reframe: samples edge/luminance energy centroid across frames
 * and generates smooth X/Y keyframes for portrait/landscape conversion.
 */
export async function generateAutoReframeKeyframes(clip: TimelineClip): Promise<Keyframe[]> {
  if (!clip.mediaId || clip.type !== 'video') {
    return [
      { id: `kf_${Date.now()}_1`, property: 'x', time: 0, value: 0, easing: 'ease-in-out' },
      { id: `kf_${Date.now()}_2`, property: 'scale', time: 0, value: 1.35, easing: 'ease-in-out' },
    ];
  }

  const stored = await getMediaBlob(clip.mediaId);
  if (!stored) return [];

  const url = URL.createObjectURL(stored.blob);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.src = url;

  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadeddata = () => resolve();
      video.onerror = () => reject(new Error('Failed to load video'));
    });

    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 36;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    const samples = Math.min(8, Math.max(3, Math.ceil(clip.duration / 1.2)));
    const keyframes: Keyframe[] = [];

    for (let s = 0; s < samples; s++) {
      const localT = (s / Math.max(1, samples - 1)) * Math.max(0.1, clip.duration - 0.1);
      video.currentTime = Math.min(video.duration - 0.05, clip.sourceStart + localT * clip.speed);
      await new Promise<void>((r) => {
        const to = setTimeout(r, 260);
        video.onseeked = () => {
          clearTimeout(to);
          r();
        };
      });

      ctx.drawImage(video, 0, 0, 64, 36);
      const px = ctx.getImageData(0, 0, 64, 36).data;
      let weightSum = 0;
      let wx = 0;

      for (let y = 1; y < 35; y++) {
        for (let x = 1; x < 63; x++) {
          const i = (y * 64 + x) * 4;
          const iRight = (y * 64 + (x + 1)) * 4;
          const edge =
            Math.abs(px[i] - px[iRight]) +
            Math.abs(px[i + 1] - px[iRight + 1]) +
            Math.abs(px[i + 2] - px[iRight + 2]);
          if (edge > 25) {
            weightSum += edge;
            wx += edge * (x / 64);
          }
        }
      }

      const centroidX = weightSum > 0 ? wx / weightSum : 0.5;
      const offsetX = Math.max(-28, Math.min(28, (0.5 - centroidX) * 65));
      keyframes.push({
        id: `reframe_x_${Date.now()}_${s}`,
        property: 'x',
        time: Number(localT.toFixed(2)),
        value: Number(offsetX.toFixed(1)),
        easing: 'ease-in-out',
      });
    }

    return keyframes;
  } finally {
    URL.revokeObjectURL(url);
  }
}
