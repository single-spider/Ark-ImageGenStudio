import type { BlackoutFill, ColorMatchMode, CropBox, MaskMode, PatchFitMode } from '../../lib/patch-studio';
import { applyAutoColorMatch } from './patch-color-match';

// Cached soft brush stamp so painting never allocates radial gradients per mousemove
let cachedStamp: { diameter: number; hardness: number; canvas: HTMLCanvasElement } | null = null;

function getSoftStamp(diameter: number, hardness: number): HTMLCanvasElement {
  const d = Math.max(2, Math.round(diameter));
  const h = Math.round(hardness);
  if (cachedStamp && cachedStamp.diameter === d && cachedStamp.hardness === h) {
    return cachedStamp.canvas;
  }
  const c = document.createElement('canvas');
  c.width = d;
  c.height = d;
  const ctx = c.getContext('2d');
  if (ctx) {
    const r = d / 2;
    const inner = Math.max(0, Math.min(0.98, h / 100)) * r;
    const grad = ctx.createRadialGradient(r, r, inner, r, r, r);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, d, d);
  }
  cachedStamp = { diameter: d, hardness: h, canvas: c };
  return c;
}

/** Fast brush segment: single GPU-accelerated round-cap line when hard, cached stamp when soft. */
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
  const d = Math.max(2, diameter);
  ctx.save();
  ctx.globalCompositeOperation = erase ? 'destination-out' : 'source-over';

  if (hardness >= 96) {
    ctx.strokeStyle = '#ffffff';
    ctx.fillStyle = '#ffffff';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = d;
    if (Math.hypot(x1 - x0, y1 - y0) < 0.5) {
      ctx.beginPath();
      ctx.arc(x0, y0, d / 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  const stamp = getSoftStamp(d, hardness);
  const half = stamp.width / 2;
  const dx = x1 - x0;
  const dy = y1 - y0;
  const dist = Math.hypot(dx, dy);
  const step = Math.max(2, d * 0.18);
  const steps = Math.max(1, Math.ceil(dist / step));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    ctx.drawImage(stamp, x0 + dx * t - half, y0 + dy * t - half);
  }
  ctx.restore();
}

/** Auto-merging filled rectangle directly onto the shared pixel mask. */
export function stampFilledRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  erase: boolean,
): void {
  const rx = width < 0 ? x + width : x;
  const ry = height < 0 ? y + height : y;
  const rw = Math.abs(width);
  const rh = Math.abs(height);
  if (rw < 1 || rh < 1) return;
  ctx.save();
  ctx.globalCompositeOperation = erase ? 'destination-out' : 'source-over';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(rx, ry, rw, rh);
  ctx.restore();
}

/** Auto-merging filled ellipse directly onto the shared pixel mask. */
export function stampFilledEllipse(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  erase: boolean,
): void {
  const rx = width < 0 ? x + width : x;
  const ry = height < 0 ? y + height : y;
  const rw = Math.abs(width);
  const rh = Math.abs(height);
  if (rw < 1 || rh < 1) return;
  ctx.save();
  ctx.globalCompositeOperation = erase ? 'destination-out' : 'source-over';
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.ellipse(rx + rw / 2, ry + rh / 2, rw / 2, rh / 2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Auto-merging freehand lasso polygon directly onto the shared pixel mask. */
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

export function maskHasPixels(maskCanvas: HTMLCanvasElement): boolean {
  const ctx = maskCanvas.getContext('2d');
  if (!ctx) return false;
  const { data } = ctx.getImageData(0, 0, maskCanvas.width, maskCanvas.height);
  for (let i = 3; i < data.length; i += 16) {
    if (data[i] > 0) return true;
  }
  return false;
}

/**
 * Build the ACTIVE (bright / editable) region mask.
 * - maskMode === 'keep': painted pixels are active (everything outside is blacked out)
 * - maskMode === 'blackout': painted pixels are blacked out (everything outside is active)
 * Note: keep feather=0 for model exports (hard edges); use feather>0 only when blending patch-back.
 */
export function buildActiveRegionMask(
  rawMask: HTMLCanvasElement,
  maskMode: MaskMode,
  feather: number,
): HTMLCanvasElement {
  const w = rawMask.width;
  const h = rawMask.height;
  let active = rawMask;

  if (maskMode === 'blackout') {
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
    active = inv;
  }

  if (feather > 0) {
    const blurred = document.createElement('canvas');
    blurred.width = w;
    blurred.height = h;
    const bctx = blurred.getContext('2d');
    if (bctx) {
      bctx.filter = `blur(${Math.min(64, Math.max(0, feather))}px)`;
      bctx.drawImage(active, 0, 0);
      bctx.filter = 'none';
    }
    return blurred;
  }

  return active;
}

/** Render source with 100% solid blackoutFill (or transparent) outside the active region. */
export function renderMaskedSource(
  source: HTMLImageElement,
  activeMask: HTMLCanvasElement,
  mode: 'blackout' | 'transparent' = 'blackout',
  fillColor: BlackoutFill = '#000000',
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
    cctx.drawImage(activeMask, 0, 0, w, h);
  }

  if (mode === 'blackout') {
    ctx.fillStyle = fillColor;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.drawImage(cutout, 0, 0);
  return out;
}

/** Compute tight bounding box around active region + context padding for high-detail round-trips. */
export function computeActiveBounds(
  activeMask: HTMLCanvasElement,
  paddingPct: number,
): CropBox | null {
  const w = activeMask.width;
  const h = activeMask.height;
  const ctx = activeMask.getContext('2d');
  if (!ctx) return null;
  const { data } = ctx.getImageData(0, 0, w, h);
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < h; y += 2) {
    const row = y * w * 4;
    for (let x = 0; x < w; x += 2) {
      if (data[row + x * 4 + 3] > 20) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) return null;

  const bw = Math.max(16, maxX - minX + 2);
  const bh = Math.max(16, maxY - minY + 2);
  const padX = Math.round((bw * Math.max(0, paddingPct)) / 100);
  const padY = Math.round((bh * Math.max(0, paddingPct)) / 100);

  const x = Math.max(0, minX - padX);
  const y = Math.max(0, minY - padY);
  const right = Math.min(w, maxX + padX + 2);
  const bottom = Math.min(h, maxY + padY + 2);
  return { x, y, width: Math.max(16, right - x), height: Math.max(16, bottom - y) };
}

export function renderCroppedMaskedSource(
  source: HTMLImageElement,
  activeMask: HTMLCanvasElement,
  cropBox: CropBox,
  fillColor: BlackoutFill = '#000000',
): HTMLCanvasElement {
  const full = renderMaskedSource(source, activeMask, 'blackout', fillColor);
  const out = document.createElement('canvas');
  out.width = cropBox.width;
  out.height = cropBox.height;
  const ctx = out.getContext('2d');
  ctx?.drawImage(
    full,
    cropBox.x,
    cropBox.y,
    cropBox.width,
    cropBox.height,
    0,
    0,
    cropBox.width,
    cropBox.height,
  );
  return out;
}

export function renderBlackWhiteMask(activeMask: HTMLCanvasElement): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = activeMask.width;
  out.height = activeMask.height;
  const ctx = out.getContext('2d');
  if (!ctx) return out;
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(activeMask, 0, 0);
  return out;
}

export function computePatchRect(
  targetX: number,
  targetY: number,
  targetW: number,
  targetH: number,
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
    baseW = targetW;
    baseH = targetH;
  } else if (fitMode === 'contain') {
    const ratio = Math.min(targetW / Math.max(1, patchW), targetH / Math.max(1, patchH));
    baseW = patchW * ratio;
    baseH = patchH * ratio;
  } else if (fitMode === 'cover') {
    const ratio = Math.max(targetW / Math.max(1, patchW), targetH / Math.max(1, patchH));
    baseW = patchW * ratio;
    baseH = patchH * ratio;
  }

  const finalW = baseW * scale;
  const finalH = baseH * scale;
  const x = targetX + (targetW - finalW) / 2 + offsetX;
  const y = targetY + (targetH - finalH) / 2 + offsetY;
  return { x, y, width: finalW, height: finalH };
}

export function compositePatch(
  source: HTMLImageElement,
  patch: HTMLImageElement,
  activeMask: HTMLCanvasElement,
  options: {
    fitMode: PatchFitMode;
    offsetX: number;
    offsetY: number;
    scale: number;
    opacity?: number;
    cropBox?: CropBox | null;
    brightness?: number;
    contrast?: number;
    warmth?: number;
    colorMatchMode?: ColorMatchMode;
    colorMatchStrength?: number;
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
    const targetX = options.cropBox ? options.cropBox.x : 0;
    const targetY = options.cropBox ? options.cropBox.y : 0;
    const targetW = options.cropBox ? options.cropBox.width : sw;
    const targetH = options.cropBox ? options.cropBox.height : sh;

    const rect = computePatchRect(
      targetX,
      targetY,
      targetW,
      targetH,
      pw,
      ph,
      options.fitMode,
      options.offsetX,
      options.offsetY,
      options.scale,
    );

    const b = 100 + (options.brightness ?? 0);
    const c = 100 + (options.contrast ?? 0);
    const filters: string[] = [];
    if (b !== 100) filters.push(`brightness(${b}%)`);
    if (c !== 100) filters.push(`contrast(${c}%)`);
    pctx.filter = filters.length ? filters.join(' ') : 'none';
    pctx.drawImage(patch, rect.x, rect.y, rect.width, rect.height);
    pctx.filter = 'none';

    const warmth = options.warmth ?? 0;
    if (warmth !== 0) {
      pctx.save();
      pctx.globalCompositeOperation = 'soft-light';
      pctx.fillStyle =
        warmth > 0
          ? `rgba(255, 168, 76, ${Math.min(0.45, warmth / 80)})`
          : `rgba(82, 164, 255, ${Math.min(0.45, Math.abs(warmth) / 80)})`;
      pctx.fillRect(rect.x, rect.y, rect.width, rect.height);
      pctx.restore();
    }

    if (options.colorMatchMode && options.colorMatchMode !== 'off') {
      applyAutoColorMatch(
        out,
        patchLayer,
        activeMask,
        options.colorMatchMode,
        options.colorMatchStrength ?? 85,
      );
    }

    pctx.globalCompositeOperation = 'destination-in';
    pctx.drawImage(activeMask, 0, 0, sw, sh);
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
