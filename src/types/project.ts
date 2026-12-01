export const PROJECT_SCHEMA_VERSION = 1;

export type AspectRatioPreset = '16:9' | '9:16' | '1:1' | '4:5' | '3:4' | '21:9' | 'custom';

export type TrackType =
  | 'video'
  | 'overlay'
  | 'image'
  | 'text'
  | 'subtitle'
  | 'sticker'
  | 'adjustment'
  | 'audio';

export type ClipType =
  | 'video'
  | 'image'
  | 'audio'
  | 'text'
  | 'subtitle'
  | 'sticker'
  | 'adjustment';

export type EasingType = 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out' | 'bezier';

export type KeyframeProperty =
  | 'x'
  | 'y'
  | 'scale'
  | 'rotation'
  | 'opacity'
  | 'blur'
  | 'volume'
  | 'effectIntensity'
  | 'maskScale'
  | 'maskFeather';

export interface BezierHandles {
  p1x: number;
  p1y: number;
  p2x: number;
  p2y: number;
}

export interface Keyframe {
  id: string;
  property: KeyframeProperty;
  time: number; // seconds relative to clip start
  value: number;
  easing: EasingType;
  bezier?: BezierHandles;
}

export type TransitionType =
  | 'none'
  | 'fade'
  | 'cross_dissolve'
  | 'zoom'
  | 'spin'
  | 'slide_left'
  | 'slide_right'
  | 'slide_up'
  | 'wipe'
  | 'blur'
  | 'glitch'
  | 'flash'
  | 'push'
  | 'rotate'
  | 'rgb_split'
  | 'light_leak'
  | 'cube_3d';

export interface TransitionConfig {
  type: TransitionType;
  duration: number; // seconds
}

export type EffectType =
  | 'gaussian_blur'
  | 'motion_blur'
  | 'glow'
  | 'neon'
  | 'sharpen'
  | 'vignette'
  | 'film_grain'
  | 'noise'
  | 'vhs'
  | 'glitch'
  | 'rgb_split'
  | 'chromatic_aberration'
  | 'lens_flare'
  | 'light_leak'
  | 'distortion'
  | 'pixelate'
  | 'mosaic'
  | 'particles'
  | 'shadow'
  | 'outline'
  | 'color_shift';

export interface EffectItem {
  id: string;
  type: EffectType;
  name: string;
  intensity: number; // 0 to 100
  enabled: boolean;
  startOffset?: number;
  duration?: number;
}

export interface ColorWheelValues {
  r: number; // -100 to 100
  g: number;
  b: number;
}

export interface ColorGrade {
  exposure: number; // -100 to 100
  brightness: number; // -100 to 100
  contrast: number; // -100 to 100
  saturation: number; // -100 to 100
  temperature: number; // -100 to 100
  tint: number; // -100 to 100
  highlights: number; // -100 to 100
  shadows: number; // -100 to 100
  whites: number; // -100 to 100
  blacks: number; // -100 to 100
  vignette: number; // 0 to 100
  sharpen: number; // 0 to 100
  filmGrain: number; // 0 to 100
  hslHue: number; // -180 to 180
  hslSat: number; // -100 to 100
  hslLum: number; // -100 to 100
  lutId: string | null;
  lutIntensity: number; // 0 to 100
  wheelLift: ColorWheelValues;
  wheelGamma: ColorWheelValues;
  wheelGain: ColorWheelValues;
  curveMid: number; // -50 to 50
  curveHigh: number; // -50 to 50
  curveShadow: number; // -50 to 50
}

export interface ChromaKeyConfig {
  enabled: boolean;
  color: string; // hex e.g. #00FF00
  tolerance: number; // 0 to 100
  edgeSoftness: number; // 0 to 100
  spillReduction: number; // 0 to 100
}

export type MaskShapeType = 'none' | 'rect' | 'circle' | 'linear' | 'freehand';

export interface MaskConfig {
  type: MaskShapeType;
  x: number; // -100 to 100 (% offset)
  y: number; // -100 to 100 (% offset)
  scaleX: number; // 0.1 to 2.0
  scaleY: number; // 0.1 to 2.0
  rotation: number; // degrees
  feather: number; // 0 to 100
  invert: boolean;
  freehandPoints: Array<{ x: number; y: number }>; // normalized 0..1
}

export type TextAnimationType =
  | 'none'
  | 'fade'
  | 'typewriter'
  | 'pop'
  | 'slide_up'
  | 'word_by_word';

export interface TextConfig {
  content: string;
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  color: string;
  gradientEnabled: boolean;
  gradientColorEnd: string;
  outlineEnabled: boolean;
  outlineColor: string;
  outlineWidth: number;
  shadowEnabled: boolean;
  shadowColor: string;
  shadowBlur: number;
  bgEnabled: boolean;
  bgColor: string;
  bgPadding: number;
  letterSpacing: number;
  lineHeight: number;
  align: 'left' | 'center' | 'right';
  animation: TextAnimationType;
  animDuration: number;
}

export interface SubtitleCue {
  id: string;
  start: number; // seconds relative to clip start
  end: number;
  text: string;
}

export interface AudioConfig {
  volume: number; // 0 to 200
  muted: boolean;
  fadeIn: number; // seconds
  fadeOut: number; // seconds
  pan: number; // -1 to 1
  eqBass: number; // -12 to 12 dB
  eqMid: number; // -12 to 12 dB
  eqTreble: number; // -12 to 12 dB
  reverb: number; // 0 to 100
  echo: number; // 0 to 100
  pitch: number; // 0.5 to 2.0
  noiseReduction: number; // 0 to 100
  voiceEnhance: boolean;
}

export interface CropConfig {
  top: number; // 0 to 0.45
  right: number;
  bottom: number;
  left: number;
}

export type BlendModeType = 'source-over' | 'screen' | 'multiply' | 'overlay' | 'lighten' | 'darken';

export interface ClipTransform {
  x: number; // -100 to 100 (% of canvas width)
  y: number; // -100 to 100 (% of canvas height)
  scale: number; // 0.1 to 4.0
  rotation: number; // degrees
  opacity: number; // 0 to 100
  flipH: boolean;
  flipV: boolean;
  blendMode: BlendModeType;
}

export interface TimelineClip {
  id: string;
  trackId: string;
  type: ClipType;
  name: string;
  mediaId?: string;
  bundledAssetId?: string;
  startTime: number; // timeline start in seconds
  duration: number; // timeline duration in seconds
  sourceStart: number; // media trim-in offset in seconds
  sourceDuration: number; // original full source duration
  speed: number; // 0.25 to 8.0
  reverse: boolean;
  freezeFrame: boolean;
  freezeSourceTime?: number;
  groupId?: string;
  transform: ClipTransform;
  crop: CropConfig;
  colorGrade: ColorGrade;
  chromaKey: ChromaKeyConfig;
  mask: MaskConfig;
  effects: EffectItem[];
  transitionIn: TransitionConfig;
  keyframes: Keyframe[];
  audio: AudioConfig;
  text?: TextConfig;
  subtitleCues?: SubtitleCue[];
  karaokeHighlight?: boolean;
}

export interface TimelineTrack {
  id: string;
  type: TrackType;
  name: string;
  order: number;
  locked: boolean;
  visible: boolean;
  muted: boolean;
  solo: boolean;
}

export interface TimelineMarker {
  id: string;
  time: number;
  label: string;
  kind: 'manual' | 'beat' | 'scene';
}

export interface BackgroundConfig {
  mode: 'black' | 'solid' | 'blur' | 'image';
  color: string;
  blurAmount: number;
  imageMediaId?: string;
}

export interface MediaAssetRef {
  id: string;
  name: string;
  kind: 'video' | 'image' | 'audio' | 'font' | 'lut';
  mimeType: string;
  size: number;
  duration: number;
  width: number;
  height: number;
  thumbnailDataUrl?: string;
  waveform?: number[];
  missing?: boolean;
  createdAt: number;
}

export type ExportResolution = '480p' | '720p' | '1080p' | '1440p' | '4k';

export interface ExportSettings {
  resolution: ExportResolution;
  frameRate: 24 | 25 | 30 | 50 | 60;
  codec: 'h264' | 'vp9' | 'vp8';
  format: 'mp4' | 'webm';
  videoBitrateMbps: number;
  audioBitrateKbps: 128 | 192 | 256 | 320;
  audioSampleRate: 44100 | 48000;
  quality: 'draft' | 'balanced' | 'high' | 'master';
}

export interface Project {
  schemaVersion: number;
  projectId: string;
  name: string;
  aspectRatio: AspectRatioPreset;
  resolution: {
    width: number;
    height: number;
  };
  frameRate: 24 | 25 | 30 | 50 | 60;
  duration: number;
  thumbnailDataUrl?: string;
  background: BackgroundConfig;
  tracks: TimelineTrack[];
  clips: TimelineClip[];
  markers: TimelineMarker[];
  assets: MediaAssetRef[];
  exportSettings: ExportSettings;
  createdAt: number;
  updatedAt: number;
}

export type PreviewQuality = 'performance' | 'balanced' | 'high';

export interface AppSettings {
  previewQuality: PreviewQuality;
  defaultResolution: ExportResolution;
  defaultFrameRate: 24 | 25 | 30 | 50 | 60;
  defaultAspectRatio: AspectRatioPreset;
  hardwareAcceleration: boolean;
  proxyMode: boolean;
  autosaveIntervalSec: number;
  snapEnabled: boolean;
  magneticTimeline: boolean;
  onboardingCompleted: boolean;
}

export interface SavedPreset {
  id: string;
  name: string;
  kind: 'color' | 'effect';
  colorGrade?: ColorGrade;
  effects?: EffectItem[];
  createdAt: number;
}

export interface LocalModelSlot {
  id: string;
  name: string;
  task: string;
  runtime: 'ONNX Runtime Web' | 'Built-in DSP';
  installed: boolean;
  builtin: boolean;
  fileName?: string;
  sizeBytes?: number;
  minRamGb: number;
  description: string;
}

export function createDefaultColorGrade(): ColorGrade {
  return {
    exposure: 0,
    brightness: 0,
    contrast: 0,
    saturation: 0,
    temperature: 0,
    tint: 0,
    highlights: 0,
    shadows: 0,
    whites: 0,
    blacks: 0,
    vignette: 0,
    sharpen: 0,
    filmGrain: 0,
    hslHue: 0,
    hslSat: 0,
    hslLum: 0,
    lutId: null,
    lutIntensity: 100,
    wheelLift: { r: 0, g: 0, b: 0 },
    wheelGamma: { r: 0, g: 0, b: 0 },
    wheelGain: { r: 0, g: 0, b: 0 },
    curveMid: 0,
    curveHigh: 0,
    curveShadow: 0,
  };
}

export function createDefaultClip(partial: Partial<TimelineClip> & { id: string; trackId: string; type: ClipType; name: string }): TimelineClip {
  return {
    startTime: 0,
    duration: 4,
    sourceStart: 0,
    sourceDuration: 4,
    speed: 1,
    reverse: false,
    freezeFrame: false,
    transform: {
      x: 0,
      y: 0,
      scale: 1,
      rotation: 0,
      opacity: 100,
      flipH: false,
      flipV: false,
      blendMode: 'source-over',
    },
    crop: { top: 0, right: 0, bottom: 0, left: 0 },
    colorGrade: createDefaultColorGrade(),
    chromaKey: {
      enabled: false,
      color: '#00FF00',
      tolerance: 32,
      edgeSoftness: 14,
      spillReduction: 35,
    },
    mask: {
      type: 'none',
      x: 0,
      y: 0,
      scaleX: 1,
      scaleY: 1,
      rotation: 0,
      feather: 10,
      invert: false,
      freehandPoints: [],
    },
    effects: [],
    transitionIn: { type: 'none', duration: 0.5 },
    keyframes: [],
    audio: {
      volume: 100,
      muted: false,
      fadeIn: 0,
      fadeOut: 0,
      pan: 0,
      eqBass: 0,
      eqMid: 0,
      eqTreble: 0,
      reverb: 0,
      echo: 0,
      pitch: 1,
      noiseReduction: 0,
      voiceEnhance: false,
    },
    ...partial,
  };
}

export function createDefaultTextConfig(content = 'CINEMOTION'): TextConfig {
  return {
    content,
    fontFamily: 'Outfit',
    fontSize: 64,
    fontWeight: 700,
    color: '#FFFFFF',
    gradientEnabled: false,
    gradientColorEnd: '#F59E0B',
    outlineEnabled: true,
    outlineColor: '#000000',
    outlineWidth: 4,
    shadowEnabled: true,
    shadowColor: 'rgba(0,0,0,0.75)',
    shadowBlur: 14,
    bgEnabled: false,
    bgColor: 'rgba(11,13,16,0.72)',
    bgPadding: 18,
    letterSpacing: 1,
    lineHeight: 1.2,
    align: 'center',
    animation: 'pop',
    animDuration: 0.45,
  };
}

export function createDefaultAppSettings(): AppSettings {
  return {
    previewQuality: 'balanced',
    defaultResolution: '1080p',
    defaultFrameRate: 30,
    defaultAspectRatio: '16:9',
    hardwareAcceleration: true,
    proxyMode: false,
    autosaveIntervalSec: 15,
    snapEnabled: true,
    magneticTimeline: true,
    onboardingCompleted: false,
  };
}

export function getDimensionsForAspect(
  aspect: AspectRatioPreset,
  customW = 1920,
  customH = 1080
): { width: number; height: number } {
  switch (aspect) {
    case '16:9':
      return { width: 1920, height: 1080 };
    case '9:16':
      return { width: 1080, height: 1920 };
    case '1:1':
      return { width: 1080, height: 1080 };
    case '4:5':
      return { width: 1080, height: 1350 };
    case '3:4':
      return { width: 1080, height: 1440 };
    case '21:9':
      return { width: 2560, height: 1080 };
    case 'custom':
      return {
        width: Math.max(320, Math.min(3840, Math.round(customW / 2) * 2)),
        height: Math.max(240, Math.min(3840, Math.round(customH / 2) * 2)),
      };
  }
}
