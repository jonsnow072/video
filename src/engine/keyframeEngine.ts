import { BezierHandles, EasingType, Keyframe, KeyframeProperty, TimelineClip } from '../types/project';

function cubicBezierY(t: number, p1x: number, p1y: number, p2x: number, p2y: number): number {
  // Newton-Raphson / binary search to solve x(u) = t, then return y(u)
  const sampleX = (u: number) =>
    3 * (1 - u) * (1 - u) * u * p1x + 3 * (1 - u) * u * u * p2x + u * u * u;
  const sampleY = (u: number) =>
    3 * (1 - u) * (1 - u) * u * p1y + 3 * (1 - u) * u * u * p2y + u * u * u;

  let lo = 0;
  let hi = 1;
  let u = t;
  for (let i = 0; i < 12; i++) {
    u = (lo + hi) * 0.5;
    const x = sampleX(u);
    if (x < t) lo = u;
    else hi = u;
  }
  return sampleY(u);
}

export function applyEasing(t: number, easing: EasingType, bezier?: BezierHandles): number {
  const clamped = Math.max(0, Math.min(1, t));
  switch (easing) {
    case 'linear':
      return clamped;
    case 'ease-in':
      return clamped * clamped * clamped;
    case 'ease-out':
      return 1 - Math.pow(1 - clamped, 3);
    case 'ease-in-out':
      return clamped < 0.5
        ? 4 * clamped * clamped * clamped
        : 1 - Math.pow(-2 * clamped + 2, 3) / 2;
    case 'bezier':
      if (!bezier) return clamped;
      return cubicBezierY(clamped, bezier.p1x, bezier.p1y, bezier.p2x, bezier.p2y);
  }
}

export function evaluateKeyframedProperty(
  keyframes: Keyframe[],
  property: KeyframeProperty,
  localTime: number,
  baseValue: number
): number {
  const list = keyframes
    .filter((k) => k.property === property)
    .sort((a, b) => a.time - b.time);

  if (list.length === 0) return baseValue;
  if (localTime <= list[0].time) return list[0].value;
  if (localTime >= list[list.length - 1].time) return list[list.length - 1].value;

  for (let i = 0; i < list.length - 1; i++) {
    const k0 = list[i];
    const k1 = list[i + 1];
    if (localTime >= k0.time && localTime <= k1.time) {
      const span = k1.time - k0.time;
      if (span <= 0.0001) return k1.value;
      const rawT = (localTime - k0.time) / span;
      const easedT = applyEasing(rawT, k0.easing, k0.bezier);
      return k0.value + (k1.value - k0.value) * easedT;
    }
  }
  return baseValue;
}

export interface EvaluatedClipState {
  x: number;
  y: number;
  scale: number;
  rotation: number;
  opacity: number;
  blur: number;
  volume: number;
  effectIntensityMultiplier: number;
  maskScale: number;
  maskFeather: number;
}

export function evaluateClipAtTime(clip: TimelineClip, timelineTime: number): EvaluatedClipState {
  const localTime = Math.max(0, timelineTime - clip.startTime);
  return {
    x: evaluateKeyframedProperty(clip.keyframes, 'x', localTime, clip.transform.x),
    y: evaluateKeyframedProperty(clip.keyframes, 'y', localTime, clip.transform.y),
    scale: evaluateKeyframedProperty(clip.keyframes, 'scale', localTime, clip.transform.scale),
    rotation: evaluateKeyframedProperty(clip.keyframes, 'rotation', localTime, clip.transform.rotation),
    opacity: evaluateKeyframedProperty(clip.keyframes, 'opacity', localTime, clip.transform.opacity),
    blur: evaluateKeyframedProperty(clip.keyframes, 'blur', localTime, 0),
    volume: evaluateKeyframedProperty(clip.keyframes, 'volume', localTime, clip.audio.volume),
    effectIntensityMultiplier:
      evaluateKeyframedProperty(clip.keyframes, 'effectIntensity', localTime, 100) / 100,
    maskScale: evaluateKeyframedProperty(clip.keyframes, 'maskScale', localTime, clip.mask.scaleX),
    maskFeather: evaluateKeyframedProperty(clip.keyframes, 'maskFeather', localTime, clip.mask.feather),
  };
}
