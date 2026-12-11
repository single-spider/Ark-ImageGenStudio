import type { MaskTint, PatchFitMode } from '../../lib/patch-studio';

export const MASK_TINT_RGB: Record<MaskTint, [number, number, number]> = {
  red: [239, 68, 68],
  purple: [139, 92, 246],
  cyan: [34, 211, 238],
  black: [10, 12, 16],
};

/** Stamp a single soft or hard circular dab onto the mask canvas. */
export function stampBrushDab(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  hardness: number,
  erase: boolean,
): void {
  const r = Math.max(1, radius);
  ctx.save();
  ctx.globalCompositeOperation = erase ? 'destination-out' : 'source-over';
  if (hardness >= 98) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  } else {
    const inner = Math.max(0, Math.min(0.98, hardness / 100)) * r;
    const grad = ctx.createRadialGradient(x, y, inner, x, y, r);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** Paint a smooth interpolated stroke between two image-space points. */
export function paintBrushSegment(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  diameter: number,
  hardness: number,
  erase: boolean,
): void {
  const radius = Math.max(1, diameter / 2);
  const dx = x1 - x0;
  const dy = y1 - y0;
  const dist = Math.hypot(dx, dy);
  const step = Math.max(1, radius * 0.22);
  const steps = Math.max(1, Math.ceil(dist / step));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    stampBrushDab(ctx, x0 + dx * t, y0 + dy * t, radius, hardness, erase);
  }
}

/** Fill a freehand polygon (lasso) into or out of the mask canvas. */
export function fillLassoPolygon(
  ctx: CanvasRenderingContext2D,
  points: Array<{ x: number; y: number }>,
  erase: boolean,
): void {
  if (points.length < 3) return;
  ctx.save();
  ctx.globalCompositeOperation = erase ? 'destination-out' : 'source-over';
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) {
    ctx.lineTo(points[i].x, points[i].y);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** Check whether the mask canvas has any painted alpha pixels. */
export function maskHasPixels(maskCanvas: HTMLCanvasElement): boolean {
  const ctx = maskCanvas.getContext('2d');
  if (!ctx) return false;
  const { data } = ctx.getImageData(0, 0, maskCanvas.width, maskCanvas.height);
  for (let i = 3; i < data.length; i += 16) {
    if (data[i] > 0) return true;
  }
  return false;
}

/** Produce final processed alpha mask applying invert and feather blur. */
export function finalizeMask(
  rawMask: HTMLCanvasElement,
  invert: boolean,
  feather: number,
): HTMLCanvasElement {
  const w = rawMask.width;
  const h = rawMask.height;
  let working = rawMask;

  if (invert) {
    const inv = document.createElement('canvas');
    inv.width = w;
    inv.height = h;
    const ictx = inv.getContext('2d');
    if (ictx) {
      ictx.fillStyle = '#ffffff';
      ictx.fillRect(0, 0, w, h);
      ictx.globalCompositeOperation = 'destination-out';
      ictx.drawImage(rawMask, 0, 0);
    }
    working = inv;
  }

  if (feather > 0) {
    const blurred = document.createElement('canvas');
    blurred.width = w;
    blurred.height = h;
    const bctx = blurred.getContext('2d');
    if (bctx) {
      bctx.filter = `blur(${Math.min(64, Math.max(0, feather))}px)`;
      bctx.drawImage(working, 0, 0);
      bctx.filter = 'none';
    }
    return blurred;
  }

  return working;
}

/** Render source image masked by the finalized mask (blackout or transparent). */
export function renderMaskedSource(
  source: HTMLImageElement,
  mask: HTMLCanvasElement,
  mode: 'blackout' | 'transparent' = 'blackout',
): HTMLCanvasElement {
  const w = source.naturalWidth || source.width;
  const h = source.naturalHeight || source.height;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d');
  if (!ctx) return out;

  const cutout = document.createElement('canvas');
  cutout.width = w;
  cutout.height = h;
  const cctx = cutout.getContext('2d');
  if (cctx) {
    cctx.drawImage(source, 0, 0, w, h);
    cctx.globalCompositeOperation = 'destination-in';
    cctx.drawImage(mask, 0, 0, w, h);
  }

  if (mode === 'blackout') {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);
  }
  ctx.drawImage(cutout, 0, 0);
  return out;
}

/** Render opaque black-and-white mask PNG (white = masked region, black = unmasked). */
export function renderBlackWhiteMask(mask: HTMLCanvasElement): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = mask.width;
  out.height = mask.height;
  const ctx = out.getContext('2d');
  if (!ctx) return out;
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(mask, 0, 0);
  return out;
}

export function computePatchRect(
  sourceW: number,
  sourceH: number,
  patchW: number,
  patchH: number,
  fitMode: PatchFitMode,
  offsetX: number,
  offsetY: number,
  scale: number,
): { x: number; y: number; width: number; height: number } {
  let baseW = patchW;
  let baseH = patchH;

  if (fitMode === 'stretch') {
    baseW = sourceW;
    baseH = sourceH;
  } else if (fitMode === 'contain') {
    const ratio = Math.min(sourceW / Math.max(1, patchW), sourceH / Math.max(1, patchH));
    baseW = patchW * ratio;
    baseH = patchH * ratio;
  } else if (fitMode === 'cover') {
    const ratio = Math.max(sourceW / Math.max(1, patchW), sourceH / Math.max(1, patchH));
    baseW = patchW * ratio;
    baseH = patchH * ratio;
  }

  const finalW = baseW * scale;
  const finalH = baseH * scale;
  const x = (sourceW - finalW) / 2 + offsetX;
  const y = (sourceH - finalH) / 2 + offsetY;
  return { x, y, width: finalW, height: finalH };
}

export function compositePatch(
  source: HTMLImageElement,
  patch: HTMLImageElement,
  mask: HTMLCanvasElement,
  options: {
    fitMode: PatchFitMode;
    offsetX: number;
    offsetY: number;
    scale: number;
    opacity?: number;
  },
): HTMLCanvasElement {
  const sw = source.naturalWidth || source.width;
  const sh = source.naturalHeight || source.height;
  const pw = patch.naturalWidth || patch.width;
  const ph = patch.naturalHeight || patch.height;

  const out = document.createElement('canvas');
  out.width = sw;
  out.height = sh;
  const ctx = out.getContext('2d');
  if (!ctx) return out;

  ctx.drawImage(source, 0, 0, sw, sh);

  const patchLayer = document.createElement('canvas');
  patchLayer.width = sw;
  patchLayer.height = sh;
  const pctx = patchLayer.getContext('2d');
  if (pctx) {
    const rect = computePatchRect(
      sw,
      sh,
      pw,
      ph,
      options.fitMode,
      options.offsetX,
      options.offsetY,
      options.scale,
    );
    pctx.drawImage(patch, rect.x, rect.y, rect.width, rect.height);
    pctx.globalCompositeOperation = 'destination-in';
    pctx.drawImage(mask, 0, 0, sw, sh);
  }

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, options.opacity ?? 1));
  ctx.drawImage(patchLayer, 0, 0);
  ctx.restore();
  return out;
}

export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to encode PNG from canvas.'));
    }, 'image/png');
  });
}

export async function imageElementToPngBlob(image: HTMLImageElement): Promise<Blob> {
  const w = image.naturalWidth || image.width;
  const h = image.naturalHeight || image.height;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx?.drawImage(image, 0, 0, w, h);
  return canvasToPngBlob(canvas);
}
