import { BUNDLED_LUTS } from '../data/bundledAssets';
import { StoredLut } from '../db/localDb';
import { ColorGrade } from '../types/project';

/**
 * Parses a standard .cube 3D LUT file into a compact Float32Array
 */
export function parseCubeLut(name: string, text: string): StoredLut {
  const lines = text.split(/\r?\n/);
  let size = 0;
  const values: number[] = [];

  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#') || line.startsWith('TITLE') || line.startsWith('DOMAIN_')) {
      continue;
    }
    if (line.startsWith('LUT_3D_SIZE')) {
      size = parseInt(line.split(/\s+/)[1], 10);
      continue;
    }
    if (line.startsWith('LUT_1D_SIZE')) {
      size = parseInt(line.split(/\s+/)[1], 10);
      continue;
    }
    const parts = line.split(/\s+/).map(Number);
    if (parts.length >= 3 && parts.slice(0, 3).every((n) => !Number.isNaN(n))) {
      values.push(parts[0], parts[1], parts[2]);
    }
  }

  if (size <= 1 || values.length < 3) {
    throw new Error('Invalid or unsupported .cube LUT file.');
  }

  return {
    id: `lut_custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: name.replace(/\.cube$/i, ''),
    size,
    table: new Float32Array(values),
    createdAt: Date.now(),
  };
}

export function resolveEffectiveColorGrade(grade: ColorGrade): ColorGrade {
  if (!grade.lutId) return grade;
  const bundled = BUNDLED_LUTS.find((l) => l.id === grade.lutId);
  if (!bundled) return grade;
  const mix = Math.max(0, Math.min(1, grade.lutIntensity / 100));
  const p = bundled.gradePatch;
  return {
    ...grade,
    contrast: grade.contrast + (p.contrast ?? 0) * mix,
    saturation: grade.saturation + (p.saturation ?? 0) * mix,
    temperature: grade.temperature + (p.temperature ?? 0) * mix,
    tint: grade.tint + (p.tint ?? 0) * mix,
    exposure: grade.exposure + (p.exposure ?? 0) * mix,
    highlights: grade.highlights + (p.highlights ?? 0) * mix,
    shadows: grade.shadows + (p.shadows ?? 0) * mix,
    whites: grade.whites + (p.whites ?? 0) * mix,
    blacks: grade.blacks + (p.blacks ?? 0) * mix,
    vignette: Math.max(grade.vignette, (p.vignette ?? 0) * mix),
    filmGrain: Math.max(grade.filmGrain, (p.filmGrain ?? 0) * mix),
  };
}

export function buildCanvasFilterString(grade: ColorGrade, extraBlurPx = 0): string {
  const g = resolveEffectiveColorGrade(grade);
  const brightness = Math.max(0.1, 1 + (g.brightness + g.exposure * 0.7) / 100);
  const contrast = Math.max(0.1, 1 + (g.contrast + g.curveHigh * 0.3 - g.curveShadow * 0.3) / 100);
  const saturate = Math.max(0, 1 + (g.saturation + g.hslSat * 0.6) / 100);
  const hueRotate = g.hslHue;
  const sepia = g.temperature > 0 ? Math.min(0.45, (g.temperature / 100) * 0.35) : 0;

  const filters: string[] = [
    `brightness(${brightness.toFixed(3)})`,
    `contrast(${contrast.toFixed(3)})`,
    `saturate(${saturate.toFixed(3)})`,
  ];
  if (Math.abs(hueRotate) > 0.5) {
    filters.push(`hue-rotate(${hueRotate.toFixed(1)}deg)`);
  }
  if (sepia > 0.01) {
    filters.push(`sepia(${sepia.toFixed(3)})`);
  }
  if (extraBlurPx > 0.2) {
    filters.push(`blur(${extraBlurPx.toFixed(1)}px)`);
  }
  return filters.join(' ');
}

export function applyCustomLutToImageData(
  imageData: ImageData,
  lut: StoredLut,
  intensityPct: number
): void {
  const mix = Math.max(0, Math.min(1, intensityPct / 100));
  if (mix <= 0.01) return;
  const data = imageData.data;
  const n = lut.size;
  const maxIdx = n - 1;
  const is3D = lut.table.length >= n * n * n * 3;
  const table = lut.table;

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i] / 255;
    const g = data[i + 1] / 255;
    const b = data[i + 2] / 255;

    let outR = r;
    let outG = g;
    let outB = b;

    if (is3D) {
      const ri = Math.min(maxIdx, Math.max(0, Math.round(r * maxIdx)));
      const gi = Math.min(maxIdx, Math.max(0, Math.round(g * maxIdx)));
      const bi = Math.min(maxIdx, Math.max(0, Math.round(b * maxIdx)));
      const idx = (bi * n * n + gi * n + ri) * 3;
      outR = table[idx];
      outG = table[idx + 1];
      outB = table[idx + 2];
    } else {
      const ri = Math.min(maxIdx, Math.max(0, Math.round(r * maxIdx)));
      const gi = Math.min(maxIdx, Math.max(0, Math.round(g * maxIdx)));
      const bi = Math.min(maxIdx, Math.max(0, Math.round(b * maxIdx)));
      outR = table[ri * 3];
      outG = table[gi * 3 + 1];
      outB = table[bi * 3 + 2];
    }

    data[i] = Math.round((r + (outR - r) * mix) * 255);
    data[i + 1] = Math.round((g + (outG - g) * mix) * 255);
    data[i + 2] = Math.round((b + (outB - b) * mix) * 255);
  }
}

export function applyPixelColorAdjustments(
  imageData: ImageData,
  grade: ColorGrade
): void {
  const g = resolveEffectiveColorGrade(grade);
  const hasAdvanced =
    Math.abs(g.temperature) > 1 ||
    Math.abs(g.tint) > 1 ||
    Math.abs(g.highlights) > 1 ||
    Math.abs(g.shadows) > 1 ||
    Math.abs(g.wheelLift.r) > 1 ||
    Math.abs(g.wheelLift.g) > 1 ||
    Math.abs(g.wheelLift.b) > 1 ||
    Math.abs(g.wheelGain.r) > 1 ||
    Math.abs(g.wheelGain.g) > 1 ||
    Math.abs(g.wheelGain.b) > 1;

  if (!hasAdvanced) return;

  const data = imageData.data;
  const temp = g.temperature * 0.45;
  const tint = g.tint * 0.4;
  const shadowsAdj = g.shadows * 0.5;
  const highlightsAdj = g.highlights * 0.5;

  for (let i = 0; i < data.length; i += 4) {
    let r = data[i];
    let gr = data[i + 1];
    let b = data[i + 2];

    const lum = (0.299 * r + 0.587 * gr + 0.114 * b) / 255;

    // Temperature & Tint
    r += temp + tint * 0.3;
    gr -= tint * 0.6;
    b -= temp - tint * 0.3;

    // Shadows / Highlights
    const shadowWeight = Math.pow(1 - lum, 2);
    const highWeight = Math.pow(lum, 2);
    const toneDelta = shadowsAdj * shadowWeight + highlightsAdj * highWeight;
    r += toneDelta;
    gr += toneDelta;
    b += toneDelta;

    // Color wheels (Lift = shadows, Gain = highlights)
    r += g.wheelLift.r * 0.5 * shadowWeight + g.wheelGain.r * 0.5 * highWeight;
    gr += g.wheelLift.g * 0.5 * shadowWeight + g.wheelGain.g * 0.5 * highWeight;
    b += g.wheelLift.b * 0.5 * shadowWeight + g.wheelGain.b * 0.5 * highWeight;

    data[i] = Math.max(0, Math.min(255, r));
    data[i + 1] = Math.max(0, Math.min(255, gr));
    data[i + 2] = Math.max(0, Math.min(255, b));
  }
}
