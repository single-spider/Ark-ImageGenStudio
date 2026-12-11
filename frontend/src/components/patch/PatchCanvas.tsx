import { useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, RefObject, WheelEvent as ReactWheelEvent } from 'react';
import type { BlackoutFill, CropBox, MaskMode, PatchTool } from '../../lib/patch-studio';
import {
  fillLassoPolygon,
  paintBrushSegment,
  stampFilledEllipse,
  stampFilledRect,
} from './patch-raster';

export type PatchViewMode = 'mask' | 'patched' | 'original';

export interface PatchCanvasHandle {
  fit: () => void;
  zoomTo: (scale: number) => void;
  zoomBy: (factor: number) => void;
}

interface DraftShape {
  kind: 'rect' | 'ellipse';
  x: number;
  y: number;
  width: number;
  height: number;
  erase: boolean;
}

interface PatchCanvasProps {
  sourceImage: HTMLImageElement | null;
  maskCanvas: HTMLCanvasElement | null;
  maskVersion: number;
  previewCanvas: HTMLCanvasElement | null;
  viewMode: PatchViewMode;
  tool: PatchTool;
  maskMode: MaskMode;
  previewDim: number;
  blackoutFill: BlackoutFill;
  brushSize: number;
  brushHardness: number;
  activeCropBox: CropBox | null;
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
  maskMode,
  previewDim,
  blackoutFill,
  brushSize,
  brushHardness,
  activeCropBox,
  onMaskStrokeStart,
  onMaskChange,
  onZoomChange,
  canvasRef,
}: PatchCanvasProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewCanvasRef = useRef<HTMLCanvasElement>(null);
  const cursorRef = useRef<HTMLDivElement>(null);
  const overlayBufRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);

  const [viewport, setViewport] = useState({ width: 800, height: 600 });
  const [cam, setCam] = useState({ x: 0, y: 0, scale: 1 });
  const [spacePan, setSpacePan] = useState(false);

  const camRef = useRef(cam);
  camRef.current = cam;

  const drawingRef = useRef(false);
  const panningRef = useRef(false);
  const lastImgPtRef = useRef<{ x: number; y: number } | null>(null);
  const shapeOriginRef = useRef<{ x: number; y: number; erase: boolean } | null>(null);
  const draftShapeRef = useRef<DraftShape | null>(null);
  const panStartRef = useRef<{ x: number; y: number; camX: number; camY: number } | null>(null);
  const lassoPtsRef = useRef<Array<{ x: number; y: number }>>([]);
  const lassoEraseRef = useRef(false);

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

  useEffect(() => {
    if (imgW > 0 && imgH > 0) fitToView();
  }, [imgW, imgH, fitToView]);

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

    const currentCam = camRef.current;
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, viewport.width, viewport.height);

    if (sourceImage && imgW > 0 && imgH > 0) {
      ctx.save();
      ctx.translate(currentCam.x, currentCam.y);
      ctx.scale(currentCam.scale, currentCam.scale);

      ctx.fillStyle = '#090b0f';
      ctx.fillRect(0, 0, imgW, imgH);

      if (viewMode === 'patched' && previewCanvas) {
        ctx.drawImage(previewCanvas, 0, 0, imgW, imgH);
      } else {
        ctx.drawImage(sourceImage, 0, 0, imgW, imgH);
      }

      // 80% dark blackout preview over the EXCLUDED region ("what the model sees")
      if (viewMode === 'mask' && maskCanvas) {
        if (!overlayBufRef.current) {
          overlayBufRef.current = document.createElement('canvas');
        }
        const buf = overlayBufRef.current;
        if (buf.width !== imgW || buf.height !== imgH) {
          buf.width = imgW;
          buf.height = imgH;
        }
        const bctx = buf.getContext('2d');
        if (bctx) {
          bctx.clearRect(0, 0, imgW, imgH);

          // Combine committed mask + active live filled shape draft so shapes visibly auto-merge while dragging!
          bctx.fillStyle = blackoutFill;
          bctx.fillRect(0, 0, imgW, imgH);

          // Build combined painted mask in a fast pass:
          // - In 'blackout' mode: we want blackoutFill ONLY where painted -> destination-in
          // - In 'keep' mode: we want blackoutFill EVERYWHERE EXCEPT painted -> destination-out
          const draft = draftShapeRef.current;
          if (!draft) {
            bctx.globalCompositeOperation = maskMode === 'blackout' ? 'destination-in' : 'destination-out';
            bctx.drawImage(maskCanvas, 0, 0, imgW, imgH);
          } else {
            // Merge draft shape with maskCanvas temporarily in bctx using source-over/destination-out
            bctx.clearRect(0, 0, imgW, imgH);
            bctx.globalCompositeOperation = 'source-over';
            bctx.drawImage(maskCanvas, 0, 0, imgW, imgH);
            if (draft.kind === 'rect') {
              stampFilledRect(bctx, draft.x, draft.y, draft.width, draft.height, draft.erase);
            } else {
              stampFilledEllipse(bctx, draft.x, draft.y, draft.width, draft.height, draft.erase);
            }
            if (maskMode === 'blackout') {
              bctx.globalCompositeOperation = 'source-in';
              bctx.fillStyle = blackoutFill;
              bctx.fillRect(0, 0, imgW, imgH);
            } else {
              bctx.globalCompositeOperation = 'source-out';
              bctx.fillStyle = blackoutFill;
              bctx.fillRect(0, 0, imgW, imgH);
            }
          }
          bctx.globalCompositeOperation = 'source-over';

          ctx.save();
          ctx.globalAlpha = previewDim;
          ctx.drawImage(buf, 0, 0, imgW, imgH);
          ctx.restore();
        }
      }

      // Active lasso preview path
      if (lassoPtsRef.current.length > 1) {
        ctx.save();
        ctx.strokeStyle = lassoEraseRef.current ? '#fca5a5' : '#f8fafc';
        ctx.lineWidth = 1.75 / currentCam.scale;
        ctx.setLineDash([6 / currentCam.scale, 4 / currentCam.scale]);
        ctx.fillStyle =
          maskMode === 'blackout'
            ? 'rgba(0, 0, 0, 0.55)'
            : 'rgba(255, 255, 255, 0.22)';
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

      // Active crop box indicator (for tight-crop round-trips)
      if (activeCropBox) {
        ctx.save();
        ctx.strokeStyle = '#34d399';
        ctx.lineWidth = 2 / currentCam.scale;
        ctx.setLineDash([8 / currentCam.scale, 5 / currentCam.scale]);
        ctx.strokeRect(activeCropBox.x, activeCropBox.y, activeCropBox.width, activeCropBox.height);
        ctx.restore();
      }

      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 1 / currentCam.scale;
      ctx.strokeRect(0, 0, imgW, imgH);

      ctx.restore();
    }

    ctx.restore();
  }, [activeCropBox, blackoutFill, imgH, imgW, maskCanvas, maskMode, previewCanvas, previewDim, sourceImage, viewMode, viewport.height, viewport.width]);

  const scheduleRedraw = useCallback(() => {
    if (rafRef.current !== null) return;
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null;
      redraw();
    });
  }, [redraw]);

  useEffect(() => {
    redraw();
  }, [redraw, cam, maskVersion]);

  useEffect(() => () => {
    if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
  }, []);

  // Direct DOM cursor updates — zero React re-renders on mousemove!
  const updateCursorDom = useCallback(
    (clientX: number, clientY: number, visible: boolean) => {
      const el = cursorRef.current;
      if (!el) return;
      const show = visible && !spacePan && (tool === 'brush' || tool === 'eraser') && viewMode === 'mask';
      if (!show) {
        el.style.opacity = '0';
        return;
      }
      const rect = hostRef.current?.getBoundingClientRect();
      const lx = clientX - (rect?.left ?? 0);
      const ly = clientY - (rect?.top ?? 0);
      const diameter = Math.max(6, brushSize * camRef.current.scale);
      el.style.opacity = '1';
      el.style.width = `${diameter}px`;
      el.style.height = `${diameter}px`;
      el.style.transform = `translate3d(${lx - diameter / 2}px, ${ly - diameter / 2}px, 0)`;
    },
    [brushSize, spacePan, tool, viewMode],
  );

  function clientToImage(clientX: number, clientY: number): { x: number; y: number } {
    const rect = hostRef.current?.getBoundingClientRect();
    const lx = clientX - (rect?.left ?? 0);
    const ly = clientY - (rect?.top ?? 0);
    const c = camRef.current;
    return {
      x: (lx - c.x) / c.scale,
      y: (ly - c.y) / c.scale,
    };
  }

  function handlePointerDown(e: ReactPointerEvent<HTMLCanvasElement>) {
    if (!sourceImage || !maskCanvas) return;
    updateCursorDom(e.clientX, e.clientY, true);

    const isPan = tool === 'pan' || spacePan || e.button === 1;
    if (isPan) {
      e.currentTarget.setPointerCapture(e.pointerId);
      panningRef.current = true;
      panStartRef.current = { x: e.clientX, y: e.clientY, camX: camRef.current.x, camY: camRef.current.y };
      return;
    }

    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = clientToImage(e.clientX, e.clientY);

    if (tool === 'rect' || tool === 'ellipse') {
      drawingRef.current = true;
      shapeOriginRef.current = { x: pt.x, y: pt.y, erase: e.altKey };
      draftShapeRef.current = { kind: tool, x: pt.x, y: pt.y, width: 0, height: 0, erase: e.altKey };
      scheduleRedraw();
      return;
    }

    if (tool === 'lasso') {
      drawingRef.current = true;
      lassoEraseRef.current = e.altKey;
      lassoPtsRef.current = [pt];
      scheduleRedraw();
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
      scheduleRedraw();
    }
  }

  function handlePointerMove(e: ReactPointerEvent<HTMLCanvasElement>) {
    updateCursorDom(e.clientX, e.clientY, true);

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

    if ((tool === 'rect' || tool === 'ellipse') && shapeOriginRef.current) {
      const o = shapeOriginRef.current;
      draftShapeRef.current = {
        kind: tool,
        x: o.x,
        y: o.y,
        width: pt.x - o.x,
        height: pt.y - o.y,
        erase: o.erase,
      };
      scheduleRedraw();
      return;
    }

    if (tool === 'lasso') {
      const prev = lassoPtsRef.current[lassoPtsRef.current.length - 1];
      if (!prev || Math.hypot(pt.x - prev.x, pt.y - prev.y) > 3 / camRef.current.scale) {
        lassoPtsRef.current.push(pt);
        scheduleRedraw();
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
      scheduleRedraw();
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

    if ((tool === 'rect' || tool === 'ellipse') && draftShapeRef.current && maskCanvas) {
      const d = draftShapeRef.current;
      draftShapeRef.current = null;
      shapeOriginRef.current = null;
      if (Math.abs(d.width) >= 4 && Math.abs(d.height) >= 4) {
        onMaskStrokeStart();
        const mctx = maskCanvas.getContext('2d');
        if (mctx) {
          if (d.kind === 'rect') stampFilledRect(mctx, d.x, d.y, d.width, d.height, d.erase);
          else stampFilledEllipse(mctx, d.x, d.y, d.width, d.height, d.erase);
        }
        onMaskChange();
      }
      scheduleRedraw();
      return;
    }

    if (tool === 'lasso' && maskCanvas && lassoPtsRef.current.length >= 3) {
      onMaskStrokeStart();
      const mctx = maskCanvas.getContext('2d');
      if (mctx) {
        fillLassoPolygon(mctx, lassoPtsRef.current, lassoEraseRef.current || e.altKey);
      }
      lassoPtsRef.current = [];
      onMaskChange();
      scheduleRedraw();
      return;
    }

    lassoPtsRef.current = [];
    // Brush/eraser finished: notify React ONCE per stroke instead of per mousemove!
    onMaskChange();
    scheduleRedraw();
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

  return (
    <div
      ref={hostRef}
      className={`ark-patch-stage ${spacePan || tool === 'pan' ? 'is-pan' : `tool-${tool}`}`}
      aria-label="Patch Studio selection canvas"
      onPointerLeave={() => {
        if (cursorRef.current) cursorRef.current.style.opacity = '0';
      }}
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
      <div
        ref={cursorRef}
        className={`ark-patch-brush-cursor ${tool === 'eraser' ? 'is-eraser' : ''}`}
        style={{ opacity: 0 }}
      />
    </div>
  );
}
