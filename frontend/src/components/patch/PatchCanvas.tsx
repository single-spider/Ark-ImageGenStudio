import { useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, RefObject, WheelEvent as ReactWheelEvent } from 'react';
import type { MaskTint, PatchTool } from '../../lib/patch-studio';
import {
  fillLassoPolygon,
  MASK_TINT_RGB,
  paintBrushSegment,
} from './patch-raster';

export type PatchViewMode = 'mask' | 'patched' | 'original';

export interface PatchCanvasHandle {
  fit: () => void;
  zoomTo: (scale: number) => void;
  zoomBy: (factor: number) => void;
}

interface PatchCanvasProps {
  sourceImage: HTMLImageElement | null;
  maskCanvas: HTMLCanvasElement | null;
  maskVersion: number;
  previewCanvas: HTMLCanvasElement | null;
  viewMode: PatchViewMode;
  tool: PatchTool;
  brushSize: number;
  brushHardness: number;
  maskOpacity: number;
  maskTint: MaskTint;
  invertMask: boolean;
  onMaskStrokeStart: () => void;
  onMaskChange: () => void;
  onZoomChange: (pct: number) => void;
  canvasRef: RefObject<PatchCanvasHandle | null>;
}

export function PatchCanvas({
  sourceImage,
  maskCanvas,
  maskVersion,
  previewCanvas,
  viewMode,
  tool,
  brushSize,
  brushHardness,
  maskOpacity,
  maskTint,
  invertMask,
  onMaskStrokeStart,
  onMaskChange,
  onZoomChange,
  canvasRef,
}: PatchCanvasProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewCanvasRef = useRef<HTMLCanvasElement>(null);
  const tintBufferRef = useRef<HTMLCanvasElement | null>(null);

  const [viewport, setViewport] = useState({ width: 800, height: 600 });
  const [cam, setCam] = useState({ x: 0, y: 0, scale: 1 });
  const [spacePan, setSpacePan] = useState(false);
  const [cursor, setCursor] = useState<{ x: number; y: number; visible: boolean }>({
    x: 0,
    y: 0,
    visible: false,
  });

  const drawingRef = useRef(false);
  const panningRef = useRef(false);
  const lastImgPtRef = useRef<{ x: number; y: number } | null>(null);
  const panStartRef = useRef<{ x: number; y: number; camX: number; camY: number } | null>(null);
  const lassoPtsRef = useRef<Array<{ x: number; y: number }>>([]);
  const [lassoTick, setLassoTick] = useState(0);

  const imgW = sourceImage?.naturalWidth || sourceImage?.width || 0;
  const imgH = sourceImage?.naturalHeight || sourceImage?.height || 0;

  const fitToView = useCallback(() => {
    if (!imgW || !imgH || !viewport.width || !viewport.height) return;
    const pad = 28;
    const availW = Math.max(80, viewport.width - pad * 2);
    const availH = Math.max(80, viewport.height - pad * 2);
    const scale = Math.min(availW / imgW, availH / imgH);
    const x = (viewport.width - imgW * scale) / 2;
    const y = (viewport.height - imgH * scale) / 2;
    setCam({ x, y, scale });
    onZoomChange(Math.round(scale * 100));
  }, [imgH, imgW, onZoomChange, viewport.height, viewport.width]);

  useImperativeHandle(
    canvasRef,
    () => ({
      fit: fitToView,
      zoomTo: (targetScale: number) => {
        if (!imgW || !imgH) return;
        const clamped = Math.max(0.1, Math.min(8, targetScale));
        const x = (viewport.width - imgW * clamped) / 2;
        const y = (viewport.height - imgH * clamped) / 2;
        setCam({ x, y, scale: clamped });
        onZoomChange(Math.round(clamped * 100));
      },
      zoomBy: (factor: number) => {
        setCam((prev) => {
          const nextScale = Math.max(0.1, Math.min(8, prev.scale * factor));
          const cx = viewport.width / 2;
          const cy = viewport.height / 2;
          const nx = cx - ((cx - prev.x) / prev.scale) * nextScale;
          const ny = cy - ((cy - prev.y) / prev.scale) * nextScale;
          onZoomChange(Math.round(nextScale * 100));
          return { x: nx, y: ny, scale: nextScale };
        });
      },
    }),
    [fitToView, imgH, imgW, onZoomChange, viewport.height, viewport.width],
  );

  // Observe container resize
  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const update = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 20 && r.height > 20) {
        setViewport({ width: Math.floor(r.width), height: Math.floor(r.height) });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Auto-fit when source image loads
  useEffect(() => {
    if (imgW > 0 && imgH > 0) fitToView();
  }, [imgW, imgH, fitToView]);

  // Spacebar temporary pan
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) {
        e.preventDefault();
        setSpacePan(true);
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePan(false);
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  // Render viewport canvas
  const redraw = useCallback(() => {
    const canvas = viewCanvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const targetW = Math.floor(viewport.width * dpr);
    const targetH = Math.floor(viewport.height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, viewport.width, viewport.height);

    if (sourceImage && imgW > 0 && imgH > 0) {
      ctx.save();
      ctx.translate(cam.x, cam.y);
      ctx.scale(cam.scale, cam.scale);

      // Subtle frame shadow / border around image
      ctx.fillStyle = '#090b0f';
      ctx.fillRect(0, 0, imgW, imgH);

      if (viewMode === 'patched' && previewCanvas) {
        ctx.drawImage(previewCanvas, 0, 0, imgW, imgH);
      } else {
        ctx.drawImage(sourceImage, 0, 0, imgW, imgH);
      }

      // Draw translucent ComfyUI-style mask tint overlay in 'mask' view
      if (viewMode === 'mask' && maskCanvas) {
        if (!tintBufferRef.current) {
          tintBufferRef.current = document.createElement('canvas');
        }
        const buf = tintBufferRef.current;
        if (buf.width !== imgW || buf.height !== imgH) {
          buf.width = imgW;
          buf.height = imgH;
        }
        const bctx = buf.getContext('2d');
        if (bctx) {
          const [r, g, b] = MASK_TINT_RGB[maskTint];
          bctx.clearRect(0, 0, imgW, imgH);
          bctx.fillStyle = `rgb(${r},${g},${b})`;
          bctx.fillRect(0, 0, imgW, imgH);
          bctx.globalCompositeOperation = invertMask ? 'destination-out' : 'destination-in';
          bctx.drawImage(maskCanvas, 0, 0, imgW, imgH);
          bctx.globalCompositeOperation = 'source-over';

          ctx.save();
          ctx.globalAlpha = maskOpacity;
          ctx.drawImage(buf, 0, 0, imgW, imgH);
          ctx.restore();
        }
      }

      // Active lasso preview path
      if (lassoPtsRef.current.length > 1) {
        ctx.save();
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 1.75 / cam.scale;
        ctx.setLineDash([6 / cam.scale, 4 / cam.scale]);
        ctx.fillStyle = 'rgba(239, 68, 68, 0.22)';
        ctx.beginPath();
        ctx.moveTo(lassoPtsRef.current[0].x, lassoPtsRef.current[0].y);
        for (let i = 1; i < lassoPtsRef.current.length; i++) {
          ctx.lineTo(lassoPtsRef.current[i].x, lassoPtsRef.current[i].y);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // Crisp 1px image border
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 1 / cam.scale;
      ctx.strokeRect(0, 0, imgW, imgH);

      ctx.restore();
    }

    ctx.restore();
  }, [cam.scale, cam.x, cam.y, imgH, imgW, invertMask, maskCanvas, maskOpacity, maskTint, previewCanvas, sourceImage, viewMode, viewport.height, viewport.width]);

  useEffect(() => {
    redraw();
  }, [redraw, maskVersion, lassoTick]);

  function clientToImage(clientX: number, clientY: number): { x: number; y: number } {
    const rect = hostRef.current?.getBoundingClientRect();
    const lx = clientX - (rect?.left ?? 0);
    const ly = clientY - (rect?.top ?? 0);
    return {
      x: (lx - cam.x) / cam.scale,
      y: (ly - cam.y) / cam.scale,
    };
  }

  function handlePointerDown(e: ReactPointerEvent<HTMLCanvasElement>) {
    if (!sourceImage || !maskCanvas) return;
    const rect = hostRef.current?.getBoundingClientRect();
    const lx = e.clientX - (rect?.left ?? 0);
    const ly = e.clientY - (rect?.top ?? 0);
    setCursor({ x: lx, y: ly, visible: true });

    const isPan = tool === 'pan' || spacePan || e.button === 1;
    if (isPan) {
      e.currentTarget.setPointerCapture(e.pointerId);
      panningRef.current = true;
      panStartRef.current = { x: e.clientX, y: e.clientY, camX: cam.x, camY: cam.y };
      return;
    }

    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = clientToImage(e.clientX, e.clientY);

    if (tool === 'lasso') {
      drawingRef.current = true;
      lassoPtsRef.current = [pt];
      setLassoTick((t) => t + 1);
      return;
    }

    onMaskStrokeStart();
    drawingRef.current = true;
    lastImgPtRef.current = pt;
    const mctx = maskCanvas.getContext('2d');
    if (mctx) {
      paintBrushSegment(
        mctx,
        pt.x,
        pt.y,
        pt.x,
        pt.y,
        brushSize,
        brushHardness,
        tool === 'eraser' || e.altKey,
      );
      onMaskChange();
      redraw();
    }
  }

  function handlePointerMove(e: ReactPointerEvent<HTMLCanvasElement>) {
    const rect = hostRef.current?.getBoundingClientRect();
    const lx = e.clientX - (rect?.left ?? 0);
    const ly = e.clientY - (rect?.top ?? 0);
    setCursor({ x: lx, y: ly, visible: true });

    if (panningRef.current && panStartRef.current) {
      const dx = e.clientX - panStartRef.current.x;
      const dy = e.clientY - panStartRef.current.y;
      setCam((prev) => ({
        ...prev,
        x: panStartRef.current!.camX + dx,
        y: panStartRef.current!.camY + dy,
      }));
      return;
    }

    if (!drawingRef.current || !maskCanvas) return;
    const pt = clientToImage(e.clientX, e.clientY);

    if (tool === 'lasso') {
      const prev = lassoPtsRef.current[lassoPtsRef.current.length - 1];
      if (!prev || Math.hypot(pt.x - prev.x, pt.y - prev.y) > 3 / cam.scale) {
        lassoPtsRef.current.push(pt);
        setLassoTick((t) => t + 1);
      }
      return;
    }

    const mctx = maskCanvas.getContext('2d');
    const last = lastImgPtRef.current ?? pt;
    if (mctx) {
      paintBrushSegment(
        mctx,
        last.x,
        last.y,
        pt.x,
        pt.y,
        brushSize,
        brushHardness,
        tool === 'eraser' || e.altKey,
      );
      lastImgPtRef.current = pt;
      onMaskChange();
      redraw();
    }
  }

  function handlePointerUp(e: ReactPointerEvent<HTMLCanvasElement>) {
    if (panningRef.current) {
      panningRef.current = false;
      panStartRef.current = null;
      return;
    }
    if (!drawingRef.current) return;
    drawingRef.current = false;
    lastImgPtRef.current = null;

    if (tool === 'lasso' && maskCanvas && lassoPtsRef.current.length >= 3) {
      onMaskStrokeStart();
      const mctx = maskCanvas.getContext('2d');
      if (mctx) {
        fillLassoPolygon(mctx, lassoPtsRef.current, e.altKey);
        onMaskChange();
      }
      lassoPtsRef.current = [];
      setLassoTick((t) => t + 1);
      redraw();
    } else {
      lassoPtsRef.current = [];
    }
  }

  function handleWheel(e: ReactWheelEvent<HTMLCanvasElement>) {
    e.preventDefault();
    const rect = hostRef.current?.getBoundingClientRect();
    const lx = e.clientX - (rect?.left ?? 0);
    const ly = e.clientY - (rect?.top ?? 0);
    const factor = e.deltaY < 0 ? 1.14 : 1 / 1.14;
    setCam((prev) => {
      const nextScale = Math.max(0.1, Math.min(8, prev.scale * factor));
      const nx = lx - ((lx - prev.x) / prev.scale) * nextScale;
      const ny = ly - ((ly - prev.y) / prev.scale) * nextScale;
      onZoomChange(Math.round(nextScale * 100));
      return { x: nx, y: ny, scale: nextScale };
    });
  }

  const showBrushRing =
    cursor.visible &&
    !spacePan &&
    (tool === 'brush' || tool === 'eraser') &&
    viewMode === 'mask';
  const cursorDiameter = Math.max(6, brushSize * cam.scale);

  return (
    <div
      ref={hostRef}
      className={`ark-patch-stage ${spacePan || tool === 'pan' ? 'is-pan' : `tool-${tool}`}`}
      aria-label="Patch Studio selection canvas"
      onPointerLeave={() => setCursor((c) => ({ ...c, visible: false }))}
    >
      <canvas
        ref={viewCanvasRef}
        className="ark-patch-viewport"
        style={{ width: viewport.width, height: viewport.height }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onWheel={handleWheel}
        onContextMenu={(e) => e.preventDefault()}
      />
      {showBrushRing && (
        <div
          className={`ark-patch-brush-cursor ${tool === 'eraser' ? 'is-eraser' : ''}`}
          style={{
            width: cursorDiameter,
            height: cursorDiameter,
            transform: `translate(${cursor.x - cursorDiameter / 2}px, ${cursor.y - cursorDiameter / 2}px)`,
          }}
        />
      )}
    </div>
  );
}
