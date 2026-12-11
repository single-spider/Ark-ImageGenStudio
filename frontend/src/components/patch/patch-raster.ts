import type { PatchFitMode, PatchShape } from '../../lib/patch-studio';

function drawShapePath(ctx: CanvasRenderingContext2D, shape: PatchShape): void {
  const x = shape.width < 0 ? shape.x + shape.width : shape.x;
  const y = shape.height < 0 ? shape.y + shape.height : shape.y;
  const w = Math.abs(shape.width);
  const h = Math.abs(shape.height);
  if (w < 1 || h < 1) return;

  ctx.beginPath();
  if (shape.type === 'ellipse') {
    ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
  } else {
    ctx.rect(x, y, w, h);
  }
  ctx.closePath();
}

export async function buildPatchMask(
  width: number,
  height: number,
  shapes: PatchShape[],
  invert: boolean,
  feather: number,
): Promise<HTMLCanvasElement> {
  const raw = document.createElement('canvas');
  raw.width = Math.max(1, Math.round(width));
  raw.height = Math.max(1, Math.round(height));
  const rctx = raw.getContext('2d');
  if (!rctx) return raw;

  if (shapes.length === 0) {
    // No shapes = full canvas selected unless inverted
    if (!invert) {
      rctx.fillStyle = '#ffffff';
      rctx.fillRect(0, 0, raw.width, raw.height);
    }
    return raw;
  }

  for (const shape of shapes) {
    rctx.save();
    rctx.globalCompositeOperation = shape.subtract ? 'destination-out' : 'source-over';
    rctx.fillStyle = '#ffffff';
    drawShapePath(rctx, shape);
    rctx.fill();
    rctx.restore();
  }

  let finalCanvas = raw;

  if (invert) {
    const inv = document.createElement('canvas');
    inv.width = raw.width;
    inv.height = raw.height;
    const ictx = inv.getContext('2d');
    if (ictx) {
      ictx.fillStyle = '#ffffff';
      ictx.fillRect(0, 0, inv.width, inv.height);
      ictx.globalCompositeOperation = 'destination-out';
      ictx.drawImage(raw, 0, 0);
    }
    finalCanvas = inv;
  }

  if (feather > 0) {
    const blurred = document.createElement('canvas');
    blurred.width = raw.width;
    blurred.height = raw.height;
    const bctx = blurred.getContext('2d');
    if (bctx) {
      bctx.filter = `blur(${Math.min(80, Math.max(0, feather))}px)`;
      bctx.drawImage(finalCanvas, 0, 0);
      bctx.filter = 'none';
    }
    return blurred;
  }

  return finalCanvas;
}

export async function renderMaskedSource(
  source: HTMLImageElement,
  mask: HTMLCanvasElement,
  mode: 'blackout' | 'transparent' = 'blackout',
): Promise<HTMLCanvasElement> {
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

export async function compositePatch(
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
): Promise<HTMLCanvasElement> {
  const sw = source.naturalWidth || source.width;
  const sh = source.naturalHeight || source.height;
  const pw = patch.naturalWidth || patch.width;
  const ph = patch.naturalHeight || patch.height;

  const out = document.createElement('canvas');
  out.width = sw;
  out.height = sh;
  const ctx = out.getContext('2d');
  if (!ctx) return out;

  // Base source image
  ctx.drawImage(source, 0, 0, sw, sh);

  // Transformed patch masked to selection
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
