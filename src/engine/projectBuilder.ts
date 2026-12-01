import { BUNDLED_TEMPLATES, ProjectTemplate } from '../data/bundledAssets';
import { saveMediaBlob, saveProject } from '../db/localDb';
import {
  AspectRatioPreset,
  createDefaultClip,
  createDefaultColorGrade,
  createDefaultTextConfig,
  getDimensionsForAspect,
  MediaAssetRef,
  Project,
  PROJECT_SCHEMA_VERSION,
  TimelineClip,
  TimelineTrack,
} from '../types/project';
import { probeMediaFile } from './audioEngine';

export function formatTimecode(sec: number, fps = 30): string {
  const clamped = Math.max(0, sec);
  const mins = Math.floor(clamped / 60);
  const secs = Math.floor(clamped % 60);
  const frames = Math.floor((clamped % 1) * fps);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}:${String(frames).padStart(2, '0')}`;
}

export function formatDurationShort(sec: number): string {
  const clamped = Math.max(0, Math.round(sec));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function createDefaultTracks(): TimelineTrack[] {
  return [
    { id: 'trk_v1', type: 'video', name: 'V1 Primary', order: 1, locked: false, visible: true, muted: false, solo: false },
    { id: 'trk_ov1', type: 'overlay', name: 'V2 Overlay', order: 2, locked: false, visible: true, muted: false, solo: false },
    { id: 'trk_stk1', type: 'sticker', name: 'Stickers', order: 3, locked: false, visible: true, muted: false, solo: false },
    { id: 'trk_txt1', type: 'text', name: 'Text', order: 4, locked: false, visible: true, muted: false, solo: false },
    { id: 'trk_sub1', type: 'subtitle', name: 'Subtitles', order: 5, locked: false, visible: true, muted: false, solo: false },
    { id: 'trk_adj1', type: 'adjustment', name: 'Adjustment', order: 6, locked: false, visible: true, muted: false, solo: false },
    { id: 'trk_a1', type: 'audio', name: 'A1 Music', order: 7, locked: false, visible: true, muted: false, solo: false },
    { id: 'trk_a2', type: 'audio', name: 'A2 Voice/SFX', order: 8, locked: false, visible: true, muted: false, solo: false },
  ];
}

export function recomputeProjectDuration(project: Project): Project {
  const duration = Math.max(
    4,
    project.clips.reduce((max, c) => Math.max(max, c.startTime + c.duration), 0)
  );
  return { ...project, duration: Number(duration.toFixed(2)) };
}

export async function createNewProject(params: {
  name: string;
  aspectRatio: AspectRatioPreset;
  frameRate: 24 | 25 | 30 | 50 | 60;
  customW?: number;
  customH?: number;
  initialMedia?: MediaAssetRef[];
}): Promise<Project> {
  const dims = getDimensionsForAspect(params.aspectRatio, params.customW, params.customH);
  const tracks = createDefaultTracks();
  const clips: TimelineClip[] = [];
  const assets: MediaAssetRef[] = [...(params.initialMedia || [])];

  let videoCursor = 0;
  let audioCursor = 0;
  let thumb = assets.find((a) => a.thumbnailDataUrl)?.thumbnailDataUrl;

  for (const media of assets) {
    if (media.kind === 'video' || media.kind === 'image') {
      const dur = media.kind === 'image' ? 5 : Math.max(0.5, media.duration);
      clips.push(
        createDefaultClip({
          id: `clip_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          trackId: 'trk_v1',
          type: media.kind,
          name: media.name,
          mediaId: media.id,
          startTime: videoCursor,
          duration: dur,
          sourceStart: 0,
          sourceDuration: dur,
        })
      );
      videoCursor += dur;
    } else if (media.kind === 'audio') {
      const dur = Math.max(0.5, media.duration);
      clips.push(
        createDefaultClip({
          id: `clip_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          trackId: 'trk_a1',
          type: 'audio',
          name: media.name,
          mediaId: media.id,
          startTime: audioCursor,
          duration: dur,
          sourceStart: 0,
          sourceDuration: dur,
        })
      );
      audioCursor += dur;
    }
  }

  const project: Project = recomputeProjectDuration({
    schemaVersion: PROJECT_SCHEMA_VERSION,
    projectId: `proj_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: params.name.trim() || 'Untitled Cut',
    aspectRatio: params.aspectRatio,
    resolution: dims,
    frameRate: params.frameRate,
    duration: Math.max(8, videoCursor, audioCursor),
    thumbnailDataUrl: thumb,
    background: { mode: 'black', color: '#07090C', blurAmount: 18 },
    tracks,
    clips,
    markers: [],
    assets,
    exportSettings: {
      resolution: '1080p',
      frameRate: params.frameRate,
      codec: 'h264',
      format: 'mp4',
      videoBitrateMbps: 12,
      audioBitrateKbps: 192,
      audioSampleRate: 48000,
      quality: 'high',
    },
    createdAt: Date.now(),
    updatedAt: Date.now(),
  });

  await saveProject(project);
  return project;
}

export async function createProjectFromTemplate(templateId: string): Promise<Project> {
  const tpl: ProjectTemplate =
    BUNDLED_TEMPLATES.find((t) => t.id === templateId) || BUNDLED_TEMPLATES[0];

  const resp = await fetch(tpl.previewImage);
  const blob = await resp.blob();
  const file = new File([blob], `${tpl.id}.jpg`, { type: blob.type || 'image/jpeg' });
  const { stored, ref } = await probeMediaFile(file);
  await saveMediaBlob(stored);

  const dims = getDimensionsForAspect(tpl.aspectRatio);
  const tracks = createDefaultTracks();

  const mainClip = createDefaultClip({
    id: `clip_tpl_${Date.now()}_1`,
    trackId: 'trk_v1',
    type: 'image',
    name: tpl.name,
    mediaId: ref.id,
    startTime: 0,
    duration: tpl.duration,
    sourceStart: 0,
    sourceDuration: tpl.duration,
    colorGrade: { ...createDefaultColorGrade(), lutId: tpl.lutId, lutIntensity: 85 },
    keyframes: [
      { id: 'kf_1', property: 'scale', time: 0, value: 1.0, easing: 'ease-out' },
      { id: 'kf_2', property: 'scale', time: tpl.duration, value: 1.14, easing: 'ease-out' },
    ],
    transitionIn: { type: 'fade', duration: 0.7 },
  });

  const titleClip = createDefaultClip({
    id: `clip_tpl_${Date.now()}_2`,
    trackId: 'trk_txt1',
    type: 'text',
    name: 'Title Overlay',
    startTime: 0.4,
    duration: Math.max(3, tpl.duration - 1),
    text: {
      ...createDefaultTextConfig(tpl.titleText),
      fontSize: 72,
      letterSpacing: 4,
      animation: 'pop',
    },
    transform: {
      x: 0,
      y: -6,
      scale: 1,
      rotation: 0,
      opacity: 100,
      flipH: false,
      flipV: false,
      blendMode: 'source-over',
    },
  });

  const subClip = createDefaultClip({
    id: `clip_tpl_${Date.now()}_3`,
    trackId: 'trk_txt1',
    type: 'text',
    name: 'Subhead',
    startTime: 0.9,
    duration: Math.max(2.5, tpl.duration - 1.5),
    text: {
      ...createDefaultTextConfig(tpl.subtitleText),
      fontFamily: 'JetBrains Mono',
      fontSize: 28,
      fontWeight: 500,
      color: '#FBBF24',
      outlineEnabled: false,
      animation: 'fade',
    },
    transform: {
      x: 0,
      y: 8,
      scale: 1,
      rotation: 0,
      opacity: 92,
      flipH: false,
      flipV: false,
      blendMode: 'source-over',
    },
  });

  const project: Project = recomputeProjectDuration({
    schemaVersion: PROJECT_SCHEMA_VERSION,
    projectId: `proj_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: tpl.name,
    aspectRatio: tpl.aspectRatio,
    resolution: dims,
    frameRate: tpl.frameRate,
    duration: tpl.duration,
    thumbnailDataUrl: ref.thumbnailDataUrl,
    background: { mode: 'black', color: '#07090C', blurAmount: 18 },
    tracks,
    clips: [mainClip, titleClip, subClip],
    markers: [],
    assets: [ref],
    exportSettings: {
      resolution: '1080p',
      frameRate: tpl.frameRate,
      codec: 'h264',
      format: 'mp4',
      videoBitrateMbps: 12,
      audioBitrateKbps: 192,
      audioSampleRate: 48000,
      quality: 'high',
    },
    createdAt: Date.now(),
    updatedAt: Date.now(),
  });

  await saveProject(project);
  return project;
}
