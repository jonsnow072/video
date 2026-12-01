import { ChromaKeyConfig, MaskConfig } from '../types/project';

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const num = parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

export function applyChromaKeyToImageData(imageData: ImageData, chroma: ChromaKeyConfig): void {
  if (!chroma.enabled) return;
  const [kr, kg, kb] = hexToRgb(chroma.color || '#00FF00');
  const data = imageData.data;

  // Threshold in Euclidean RGB distance (scaled 0..441)
  const toleranceDist = (chroma.tolerance / 100) * 210 + 14;
  const softnessDist = (chroma.edgeSoftness / 100) * 90 + 4;
  const spill = chroma.spillReduction / 100;

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];

    const dr = r - kr;
    const dg = g - kg;
    const db = b - kb;
    const dist = Math.sqrt(dr * dr + dg * dg + db * db);

    if (dist < toleranceDist) {
      data[i + 3] = 0;
    } else if (dist < toleranceDist + softnessDist) {
      const alphaFactor = (dist - toleranceDist) / softnessDist;
      data[i + 3] = Math.round(data[i + 3] * alphaFactor);

      // Spill suppression on semi-transparent edges
      if (spill > 0.05) {
        if (kg >= kr && kg >= kb) {
          const avgRB = (r + b) * 0.5;
          if (g > avgRB) {
            data[i + 1] = Math.round(g - (g - avgRB) * spill);
          }
        } else if (kb >= kr && kb >= kg) {
          const avgRG = (r + g) * 0.5;
          if (b > avgRG) {
            data[i + 2] = Math.round(b - (b - avgRG) * spill);
          }
        }
      }
    }
  }
}

export function applyMaskClipPath(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  mask: MaskConfig,
  overrideScale?: number
): boolean {
  if (!mask || mask.type === 'none') return false;

  const cx = width * 0.5 + (mask.x / 100) * width;
  const cy = height * 0.5 + (mask.y / 100) * height;
  const sx = overrideScale !== undefined ? overrideScale : mask.scaleX;
  const sy = overrideScale !== undefined ? overrideScale : mask.scaleY;

  ctx.save();
  ctx.beginPath();

  if (mask.type === 'circle') {
    const rx = Math.max(8, width * 0.38 * sx);
    const ry = Math.max(8, height * 0.38 * sy);
    ctx.translate(cx, cy);
    ctx.rotate((mask.rotation * Math.PI) / 180);
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
  } else if (mask.type === 'rect') {
    const rw = Math.max(16, width * 0.72 * sx);
    const rh = Math.max(16, height * 0.72 * sy);
    ctx.translate(cx, cy);
    ctx.rotate((mask.rotation * Math.PI) / 180);
    ctx.rect(-rw / 2, -rh / 2, rw, rh);
  } else if (mask.type === 'linear') {
    ctx.translate(cx, cy);
    ctx.rotate((mask.rotation * Math.PI) / 180);
    ctx.rect(-width * 2, -height * 2, width * 2, height * 4);
  } else if (mask.type === 'freehand' && mask.freehandPoints.length >= 3) {
    const pts = mask.freehandPoints;
    ctx.moveTo(pts[0].x * width, pts[0].y * height);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i].x * width, pts[i].y * height);
    }
    ctx.closePath();
  } else {
    ctx.restore();
    return false;
  }

  if (mask.invert) {
    // Draw outer canvas rect around path and clip with evenodd
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.rect(0, 0, width, height);
    ctx.clip('evenodd');
  } else {
    ctx.clip();
  }

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  return true;
}
