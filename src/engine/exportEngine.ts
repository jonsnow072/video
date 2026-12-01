import { listLuts } from '../db/localDb';
import { ExportResolution, ExportSettings, Project } from '../types/project';
import { TimelineAudioMixer } from './audioEngine';
import { MediaElementCache, renderFrameToCanvas } from './compositor';

export interface ExportProgressState {
  status: 'idle' | 'preparing' | 'rendering' | 'finalizing' | 'completed' | 'cancelled' | 'error';
  progress: number; // 0 to 1
  currentTime: number;
  totalDuration: number;
  renderedFrames: number;
  totalFrames: number;
  elapsedSec: number;
  etaSec: number;
  outputBlob?: Blob;
  outputFileName?: string;
  mimeType?: string;
  errorMessage?: string;
}

export function getExportDimensions(
  resolution: ExportResolution,
  projectAspect: { width: number; height: number }
): { width: number; height: number } {
  const targetShortSide =
    resolution === '480p'
      ? 480
      : resolution === '720p'
      ? 720
      : resolution === '1080p'
      ? 1080
      : resolution === '1440p'
      ? 1440
      : 2160;

  const isLandscape = projectAspect.width >= projectAspect.height;
  const ratio = projectAspect.width / Math.max(1, projectAspect.height);

  if (isLandscape) {
    const h = targetShortSide;
    const w = Math.round((h * ratio) / 2) * 2;
    return { width: w, height: h };
  } else {
    const w = targetShortSide;
    const h = Math.round((w / ratio) / 2) * 2;
    return { width: w, height: h };
  }
}

export function selectSupportedCodec(settings: ExportSettings): { mimeType: string; ext: string } {
  const candidates: Array<{ mime: string; ext: string }> =
    settings.format === 'mp4'
      ? [
          { mime: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4' },
          { mime: 'video/mp4', ext: 'mp4' },
          { mime: 'video/webm;codecs=vp9,opus', ext: 'webm' },
          { mime: 'video/webm;codecs=vp8,opus', ext: 'webm' },
          { mime: 'video/webm', ext: 'webm' },
        ]
      : [
          { mime: 'video/webm;codecs=vp9,opus', ext: 'webm' },
          { mime: 'video/webm;codecs=vp8,opus', ext: 'webm' },
          { mime: 'video/webm', ext: 'webm' },
        ];

  for (const c of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c.mime)) {
      return { mimeType: c.mime, ext: c.ext };
    }
  }
  return { mimeType: 'video/webm', ext: 'webm' };
}

export function estimateOutputSizeMb(durationSec: number, settings: ExportSettings): number {
  const totalMbps = settings.videoBitrateMbps + settings.audioBitrateKbps / 1000;
  return Number(((totalMbps * Math.max(1, durationSec)) / 8).toFixed(1));
}

export async function runOfflineExport(
  project: Project,
  settings: ExportSettings,
  signal: AbortSignal,
  onProgress: (state: ExportProgressState) => void
): Promise<Blob> {
  const totalDuration = Math.max(
    1,
    project.clips.reduce((max, c) => Math.max(max, c.startTime + c.duration), 0)
  );
  const fps = settings.frameRate;
  const totalFrames = Math.ceil(totalDuration * fps);
  const dims = getExportDimensions(settings.resolution, project.resolution);
  const { mimeType, ext } = selectSupportedCodec(settings);

  const startMs = performance.now();
  onProgress({
    status: 'preparing',
    progress: 0.02,
    currentTime: 0,
    totalDuration,
    renderedFrames: 0,
    totalFrames,
    elapsedSec: 0,
    etaSec: totalDuration,
  });

  const canvas = document.createElement('canvas');
  canvas.width = dims.width;
  canvas.height = dims.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;

  const cache = new MediaElementCache();
  const luts = await listLuts();
  cache.registerLuts(luts);

  const mixer = new TimelineAudioMixer();

  // Preload media assets
  for (const clip of project.clips) {
    if (signal.aborted) throw new Error('Export cancelled by user');
    if (clip.mediaId) {
      await cache.ensureMediaLoaded(clip.mediaId);
      if (clip.type === 'audio' || clip.type === 'video') {
        await mixer.preloadClipAudio(clip.mediaId);
      }
    } else if (clip.bundledAssetId) {
      await cache.ensureBundledAssetLoaded(clip.bundledAssetId);
    }
  }

  const videoStream = canvas.captureStream(fps);
  const audioStream = mixer.getExportStream();
  const combinedTracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];
  if (audioStream) {
    for (const at of audioStream.getAudioTracks()) {
      combinedTracks.push(at);
    }
  }
  const combinedStream = new MediaStream(combinedTracks);

  const recorder = new MediaRecorder(combinedStream, {
    mimeType,
    videoBitsPerSecond: settings.videoBitrateMbps * 1_000_000,
    audioBitsPerSecond: settings.audioBitrateKbps * 1000,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  const stoppedPromise = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
    recorder.onerror = () => reject(new Error('Hardware encoder error during export'));
  });

  recorder.start(250);
  // Start real-time synced Web Audio graph muted to speakers so export captures clean mixed audio
  await mixer.startPlayback(project.clips, project.tracks, 0, true);

  let renderedFrames = 0;
  try {
    const renderStart = performance.now();
    while (!signal.aborted) {
      const elapsedSec = (performance.now() - renderStart) / 1000;
      if (elapsedSec >= totalDuration) break;

      await renderFrameToCanvas(ctx, dims.width, dims.height, project, elapsedSec, cache, false);
      renderedFrames++;

      const prog = Math.min(0.97, elapsedSec / totalDuration);
      const totalElapsed = (performance.now() - startMs) / 1000;
      const etaSec = prog > 0.02 ? (totalElapsed / prog) * (1 - prog) : totalDuration;

      onProgress({
        status: 'rendering',
        progress: prog,
        currentTime: elapsedSec,
        totalDuration,
        renderedFrames,
        totalFrames,
        elapsedSec: totalElapsed,
        etaSec,
      });

      await new Promise((r) => setTimeout(r, Math.max(8, 1000 / fps)));
    }

    if (signal.aborted) {
      recorder.stop();
      throw new Error('Export cancelled');
    }

    onProgress({
      status: 'finalizing',
      progress: 0.99,
      currentTime: totalDuration,
      totalDuration,
      renderedFrames,
      totalFrames,
      elapsedSec: (performance.now() - startMs) / 1000,
      etaSec: 0,
    });

    recorder.stop();
    const outputBlob = await stoppedPromise;
    const safeName = project.name.replace(/[^a-zA-Z0-9_-]+/g, '_') || 'cinemotion_export';
    const outputFileName = `${safeName}_${settings.resolution}.${ext}`;

    onProgress({
      status: 'completed',
      progress: 1,
      currentTime: totalDuration,
      totalDuration,
      renderedFrames,
      totalFrames,
      elapsedSec: (performance.now() - startMs) / 1000,
      etaSec: 0,
      outputBlob,
      outputFileName,
      mimeType,
    });

    return outputBlob;
  } finally {
    mixer.stopAll();
    mixer.disconnectExportStream();
    mixer.dispose();
    cache.dispose();
  }
}
