import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Brush, Check, Circle, ClipboardPaste, Copy, Crop, Download, Eraser,
  Hand, Lasso, Maximize2, Minus, Plus, Redo2, RotateCcw, Save, Square, Trash2, Undo2, X,
} from 'lucide-react';
import { useCanvasImage } from '../canvas/useCanvasImage';
import { pastedImages, readClipboardImage, writeClipboardPngPromise } from '../../lib/clipboard-images';
import { usePatchStudio, type BlackoutFill, type PatchTool } from '../../lib/patch-studio';
import type { StudioAsset } from '../../types/studio';
import { PatchCanvas, type PatchCanvasHandle, type PatchViewMode } from './PatchCanvas';
import { PatchCompatibility } from './PatchCompatibility';
import { PatchReferenceSlot } from './PatchReferenceSlot';
import { PatchSlot } from './PatchSlot';
import {
  buildActiveRegionMask,
  canvasToPngBlob,
  compositePatch,
  computeActiveBounds,
  maskHasPixels,
  renderBlackWhiteMask,
  renderCroppedMaskedSource,
  renderMaskedSource,
} from './patch-raster';
import './PatchStudio.css';

interface PatchStudioProps {
  assets: StudioAsset[];
  onSaveVariant: (file: File, sourceAssetId: string, referenceAssetId?: string) => Promise<void>;
  onToast: (message: string, detail?: string) => void;
}

const MAX_UNDO = 25;

export function PatchStudio({ assets, onSaveVariant, onToast }: PatchStudioProps) {
  const {
    open, session, close, setMaskDataUrl, addReferenceAsset, removeReferenceAsset,
    setPatchAsset, setPatchDataUrl, setMaskMode, setPreviewDim, setBlackoutFill,
    setFeather, setBrush, setCropPaddingPct, setActiveCropBox,
    setFitMode, setTransform, setStatus, resetPatchPlacement,
  } = usePatchStudio();

  const [tool, setTool] = useState<PatchTool>('rect');
  const [rightTab, setRightTab] = useState<'mask' | 'patch'>('mask');
  const [viewMode, setViewMode] = useState<PatchViewMode>('mask');
  const [blinkOriginal, setBlinkOriginal] = useState(false);
  const [zoomPct, setZoomPct] = useState(100);
  const [maskVersion, setMaskVersion] = useState(0);
  const [previewCanvas, setPreviewCanvas] = useState<HTMLCanvasElement | null>(null);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ text: string; tone: 'ok' | 'err' } | null>(null);
  const statusTimerRef = useRef<number | null>(null);

  const flashStatus = useCallback((text: string, tone: 'ok' | 'err' = 'ok') => {
    setStatusMsg({ text, tone });
    if (statusTimerRef.current !== null) window.clearTimeout(statusTimerRef.current);
    statusTimerRef.current = window.setTimeout(() => setStatusMsg(null), 4000);
  }, []);

  const canvasHandleRef = useRef<PatchCanvasHandle | null>(null);
  const maskCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const maskOwnerRef = useRef<string | null>(null);
  const undoStackRef = useRef<ImageData[]>([]);
  const redoStackRef = useRef<ImageData[]>([]);
  const [historyMeta, setHistoryMeta] = useState({ undo: 0, redo: 0 });

  const sourceAsset = useMemo(
    () => assets.find((a) => a.id === session?.sourceAssetId) ?? null,
    [assets, session?.sourceAssetId],
  );
  const referenceAssets = useMemo(
    () =>
      (session?.referenceAssetIds ?? [])
        .map((id) => assets.find((a) => a.id === id))
        .filter((a): a is StudioAsset => Boolean(a)),
    [assets, session?.referenceAssetIds],
  );
  const patchAsset = useMemo(
    () => assets.find((a) => a.id === session?.patchAssetId) ?? null,
    [assets, session?.patchAssetId],
  );

  const patchSrc = session?.patchDataUrl ?? patchAsset?.src ?? null;
  const sourceLoad = useCanvasImage(sourceAsset?.src);
  const patchLoad = useCanvasImage(patchSrc ?? undefined);

  const sourceW = sourceLoad.image?.naturalWidth || sourceLoad.image?.width || 0;
  const sourceH = sourceLoad.image?.naturalHeight || sourceLoad.image?.height || 0;
  const patchW = patchLoad.image?.naturalWidth || patchLoad.image?.width || 0;
  const patchH = patchLoad.image?.naturalHeight || patchLoad.image?.height || 0;

  const persistMaskSnapshot = useCallback(() => {
    const mc = maskCanvasRef.current;
    if (!mc) return;
    try {
      setMaskDataUrl(maskHasPixels(mc) ? mc.toDataURL('image/png') : undefined);
    } catch {
      // Ignore serialization errors
    }
  }, [setMaskDataUrl]);

  const handleMaskChanged = useCallback(() => {
    setMaskVersion((v) => v + 1);
    persistMaskSnapshot();
  }, [persistMaskSnapshot]);

  const minimizePatchStudio = useCallback(() => {
    persistMaskSnapshot();
    close();
    onToast('Patch Studio WIP saved', 'Click Resume Patch in the top bar anytime.');
  }, [close, onToast, persistMaskSnapshot]);

  // Initialize offscreen mask canvas ONLY when switching to a different source image/dimensions
  // (never wipe the mask when closing & reopening on the same image!)
  useEffect(() => {
    if (!sourceAsset?.id || !sourceW || !sourceH) return;
    const ownerKey = `${sourceAsset.id}:${sourceW}x${sourceH}`;
    if (maskCanvasRef.current && maskOwnerRef.current === ownerKey) {
      return;
    }
    const c = document.createElement('canvas');
    c.width = sourceW;
    c.height = sourceH;
    maskCanvasRef.current = c;
    maskOwnerRef.current = ownerKey;
    undoStackRef.current = [];
    redoStackRef.current = [];
    setHistoryMeta({ undo: 0, redo: 0 });
    setViewMode('mask');

    if (session?.maskDataUrl) {
      const saved = new Image();
      saved.onload = () => {
        if (maskOwnerRef.current !== ownerKey || !maskCanvasRef.current) return;
        const ctx = maskCanvasRef.current.getContext('2d');
        ctx?.drawImage(saved, 0, 0, sourceW, sourceH);
        setMaskVersion((v) => v + 1);
      };
      saved.src = session.maskDataUrl;
    } else {
      setMaskVersion((v) => v + 1);
    }
  }, [session?.maskDataUrl, sourceAsset?.id, sourceW, sourceH]);

  const pushUndoSnapshot = useCallback(() => {
    const mc = maskCanvasRef.current;
    const ctx = mc?.getContext('2d');
    if (!mc || !ctx) return;
    const snap = ctx.getImageData(0, 0, mc.width, mc.height);
    undoStackRef.current = [...undoStackRef.current.slice(-(MAX_UNDO - 1)), snap];
    redoStackRef.current = [];
    setHistoryMeta({ undo: undoStackRef.current.length, redo: 0 });
  }, []);

  const handleUndo = useCallback(() => {
    const mc = maskCanvasRef.current;
    const ctx = mc?.getContext('2d');
    if (!mc || !ctx || undoStackRef.current.length === 0) return;
    const current = ctx.getImageData(0, 0, mc.width, mc.height);
    const prev = undoStackRef.current.pop()!;
    redoStackRef.current.push(current);
    ctx.putImageData(prev, 0, 0);
    setHistoryMeta({ undo: undoStackRef.current.length, redo: redoStackRef.current.length });
    handleMaskChanged();
  }, [handleMaskChanged]);

  const handleRedo = useCallback(() => {
    const mc = maskCanvasRef.current;
    const ctx = mc?.getContext('2d');
    if (!mc || !ctx || redoStackRef.current.length === 0) return;
    const current = ctx.getImageData(0, 0, mc.width, mc.height);
    const next = redoStackRef.current.pop()!;
    undoStackRef.current.push(current);
    ctx.putImageData(next, 0, 0);
    setHistoryMeta({ undo: undoStackRef.current.length, redo: redoStackRef.current.length });
    handleMaskChanged();
  }, [handleMaskChanged]);

  const handleClearMask = useCallback(() => {
    const mc = maskCanvasRef.current;
    const ctx = mc?.getContext('2d');
    if (!mc || !ctx) return;
    pushUndoSnapshot();
    ctx.clearRect(0, 0, mc.width, mc.height);
    setActiveCropBox(null);
    handleMaskChanged();
  }, [handleMaskChanged, pushUndoSnapshot, setActiveCropBox]);

  // Rebuild live composite preview ONLY when patch/settings change or a stroke finishes (maskVersion)
  useEffect(() => {
    const mc = maskCanvasRef.current;
    if (!open || !session || !sourceLoad.image || !patchLoad.image || !mc) {
      setPreviewCanvas(null);
      return;
    }
    const activeMask = buildActiveRegionMask(mc, session.maskMode, session.feather);
    const composited = compositePatch(sourceLoad.image, patchLoad.image, activeMask, {
      fitMode: session.fitMode,
      offsetX: session.offsetX,
      offsetY: session.offsetY,
      scale: session.scale,
      opacity: session.opacity,
      cropBox: session.activeCropBox,
      brightness: session.patchBrightness,
      contrast: session.patchContrast,
      warmth: session.patchWarmth,
      colorMatchMode: session.colorMatchMode ?? 'lab',
      colorMatchStrength: session.colorMatchStrength ?? 85,
    });
    setPreviewCanvas(composited);
  }, [
    open,
    session,
    sourceLoad.image,
    patchLoad.image,
    maskVersion,
  ]);

  // Keyboard shortcuts
  useEffect(() => {
    if (!open || !session) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        minimizePatchStudio();
        return;
      }
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      if (event.key === '\\') {
        setBlinkOriginal(true);
        return;
      }
      const mod = event.ctrlKey || event.metaKey;
      if (mod && event.key.toLowerCase() === 'z' && !event.shiftKey) {
        event.preventDefault();
        handleUndo();
        return;
      }
      if ((mod && event.key.toLowerCase() === 'y') || (mod && event.shiftKey && event.key.toLowerCase() === 'z')) {
        event.preventDefault();
        handleRedo();
        return;
      }
      if (mod) return;
      const k = event.key.toLowerCase();
      if (k === 'r') setTool('rect');
      else if (k === 'o') setTool('ellipse');
      else if (k === 'b') setTool('brush');
      else if (k === 'e') setTool('eraser');
      else if (k === 'l') setTool('lasso');
      else if (k === 'h') setTool('pan');
      else if (event.key === '[') setBrush({ brushSize: Math.max(4, session.brushSize - 8) });
      else if (event.key === ']') setBrush({ brushSize: Math.min(256, session.brushSize + 8) });
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === '\\') setBlinkOriginal(false);
    };
    const onWindowPaste = (event: ClipboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      const files = pastedImages(event.clipboardData);
      if (files.length > 0) {
        event.preventDefault();
        const reader = new FileReader();
        reader.onload = () => {
          setPatchDataUrl(String(reader.result));
          setRightTab('patch');
          setViewMode('patched');
          onToast('Patch pasted from clipboard', files[0].name);
        };
        reader.readAsDataURL(files[0]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('paste', onWindowPaste);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('paste', onWindowPaste);
    };
  }, [handleRedo, handleUndo, minimizePatchStudio, onToast, open, session, setBrush, setPatchDataUrl]);

  if (!open || !session || !sourceAsset) return null;

  /** Hard-edged (0px feather) active mask for clean external model exports. */
  function buildHardExportMask(): HTMLCanvasElement | null {
    const mc = maskCanvasRef.current;
    if (!mc || !session) return null;
    if (session.maskMode === 'keep' && !maskHasPixels(mc)) {
      onToast('Draw a region first', 'Use Rectangle (R), Ellipse (O), or Brush (B).');
      return null;
    }
    return buildActiveRegionMask(mc, session.maskMode, 0);
  }

  async function copyMasked(mode: 'blackout' | 'transparent') {
    if (!sourceLoad.image || !session) {
      flashStatus('Image still loading', 'err');
      return;
    }
    if (!sourceLoad.readable) {
      flashStatus('CORS blocked pixel read — update Firefox bridge (install.ps1) or use local app', 'err');
      onToast('Image pixel access blocked (CORS)', 'Re-run native_bridge/install.ps1 for Firefox Bridge or use the local app.');
      return;
    }
    const activeMask = buildHardExportMask();
    if (!activeMask) {
      flashStatus('Draw a region first', 'err');
      return;
    }
    const img = sourceLoad.image;
    const fill = session.blackoutFill;
    try {
      setActiveCropBox(null);
      await writeClipboardPngPromise(() => {
        const masked = renderMaskedSource(img, activeMask, mode, fill);
        return canvasToPngBlob(masked);
      });
      const label = mode === 'blackout' ? `Copied 100% blackout (${sourceW}×${sourceH})` : `Copied cutout (${sourceW}×${sourceH})`;
      flashStatus(label, 'ok');
      onToast(
        mode === 'blackout' ? '100% blackout image copied' : 'Transparent cutout copied',
        `${sourceW}×${sourceH} PNG (hard edges)`,
      );
    } catch (err) {
      flashStatus(`Copy failed: ${err instanceof Error ? err.message : String(err)}`, 'err');
      onToast('Clipboard copy failed', String(err));
    }
  }

  async function copyCroppedRegion() {
    if (!sourceLoad.image || !session) {
      flashStatus('Image still loading', 'err');
      return;
    }
    if (!sourceLoad.readable) {
      flashStatus('CORS blocked pixel read — update Firefox bridge (install.ps1) or use local app', 'err');
      onToast('Image pixel access blocked (CORS)', 'Re-run native_bridge/install.ps1 for Firefox Bridge or use the local app.');
      return;
    }
    const activeMask = buildHardExportMask();
    if (!activeMask) {
      flashStatus('Draw a region first', 'err');
      return;
    }
    const cropBox = computeActiveBounds(activeMask, session.cropPaddingPct);
    if (!cropBox) {
      flashStatus('No active region to crop', 'err');
      onToast('No active region to crop');
      return;
    }
    const img = sourceLoad.image;
    const fill = session.blackoutFill;
    try {
      await writeClipboardPngPromise(() => {
        const cropped = renderCroppedMaskedSource(img, activeMask, cropBox, fill);
        return canvasToPngBlob(cropped);
      });
      setActiveCropBox(cropBox);
      flashStatus(`Copied tight crop (${cropBox.width}×${cropBox.height})`, 'ok');
      onToast(
        'Cropped region copied',
        `${cropBox.width}×${cropBox.height} — pasted patch will auto-snap here`,
      );
    } catch (err) {
      flashStatus(`Copy failed: ${err instanceof Error ? err.message : String(err)}`, 'err');
      onToast('Clipboard copy failed', String(err));
    }
  }

  async function exportMaskPng(kind: 'masked' | 'bw') {
    if (!sourceLoad.image || !sourceAsset || !session) return;
    const activeMask = buildHardExportMask();
    if (!activeMask) return;
    try {
      const canvas = kind === 'bw'
        ? renderBlackWhiteMask(activeMask)
        : renderMaskedSource(sourceLoad.image, activeMask, 'blackout', session.blackoutFill);
      const blob = await canvasToPngBlob(canvas);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${sourceAsset.id}_${kind === 'bw' ? 'mask' : 'masked'}.png`;
      a.click();
      URL.revokeObjectURL(url);
      onToast(kind === 'bw' ? 'Mask PNG exported' : 'Masked image exported');
    } catch (err) {
      onToast('Export failed', String(err));
    }
  }

  async function quickPastePatch() {
    try {
      const file = await readClipboardImage();
      if (!file) {
        onToast('Clipboard contains no image', 'Copy an image or press Ctrl+V.');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        setPatchDataUrl(String(reader.result));
        setRightTab('patch');
        setViewMode('patched');
        onToast('Patch pasted', file.name);
      };
      reader.readAsDataURL(file);
    } catch {
      onToast('Clipboard read blocked', 'Press Ctrl+V anywhere in Patch Studio or import a file.');
    }
  }

  function handleApplyPatch() {
    if (!patchLoad.image) {
      setRightTab('patch');
      onToast('No replacement patch loaded', 'Paste (Ctrl+V) or import a patch image first.');
      return;
    }
    setStatus('patched');
    setViewMode('patched');
    onToast('Patch preview applied');
  }

  async function handleSaveVariant() {
    const mc = maskCanvasRef.current;
    if (!sourceLoad.image || !patchLoad.image || !session || !sourceAsset || !mc) {
      onToast('Load a replacement patch first');
      return;
    }
    setSaving(true);
    try {
      const activeMask = buildActiveRegionMask(mc, session.maskMode, session.feather);
      const result = compositePatch(sourceLoad.image, patchLoad.image, activeMask, {
        fitMode: session.fitMode,
        offsetX: session.offsetX,
        offsetY: session.offsetY,
        scale: session.scale,
        opacity: session.opacity,
        cropBox: session.activeCropBox,
        brightness: session.patchBrightness,
        contrast: session.patchContrast,
        warmth: session.patchWarmth,
        colorMatchMode: session.colorMatchMode ?? 'lab',
        colorMatchStrength: session.colorMatchStrength ?? 85,
      });
      const blob = await canvasToPngBlob(result);
      const file = new File([blob], `${sourceAsset.id}_patched.png`, { type: 'image/png' });
      await onSaveVariant(file, sourceAsset.id, session.referenceAssetIds?.[0]);
      setStatus('patched');
      close();
    } catch (err) {
      onToast('Save variant failed', String(err));
    } finally {
      setSaving(false);
    }
  }

  const effectiveView: PatchViewMode = blinkOriginal ? 'original' : viewMode;
  const targetW = session.activeCropBox ? session.activeCropBox.width : sourceW;
  const targetH = session.activeCropBox ? session.activeCropBox.height : sourceH;

  return (
    <div
      className="ark-patch-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Patch Studio"
    >
      <div className="ark-patch-shell">
        <header className="ark-patch-header">
          <div className="ark-patch-title">
            <span className="ark-patch-kicker">PATCH STUDIO</span>
            <h2>{sourceAsset.title}</h2>
            {sourceW > 0 && <span className="ark-patch-dims">{sourceW}×{sourceH}</span>}
          </div>

          <div className="ark-patch-header-center">
            <div className="ark-patch-view-pill" role="group" aria-label="Masking mode">
              <button
                type="button"
                className={session.maskMode === 'blackout' ? 'is-active' : ''}
                title="Drawn shapes turn dark (blacked out on copy); rest stays bright"
                onClick={() => setMaskMode('blackout')}
              >
                Blackout Painted
              </button>
              <button
                type="button"
                className={session.maskMode === 'keep' ? 'is-active' : ''}
                title="Drawn shapes stay bright; everything outside turns dark (blacked out on copy)"
                onClick={() => setMaskMode('keep')}
              >
                Keep Painted
              </button>
            </div>

            <div className="ark-patch-view-pill" role="tablist" aria-label="Canvas preview mode">
              <button
                type="button"
                role="tab"
                aria-selected={effectiveView === 'mask'}
                className={effectiveView === 'mask' ? 'is-active' : ''}
                onClick={() => setViewMode('mask')}
              >
                Mask
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={effectiveView === 'original'}
                className={effectiveView === 'original' ? 'is-active' : ''}
                onClick={() => setViewMode('original')}
              >
                Original
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={effectiveView === 'patched'}
                className={effectiveView === 'patched' ? 'is-active' : ''}
                disabled={!previewCanvas}
                onClick={() => setViewMode('patched')}
                title="Hold \ key anytime to blink Original"
              >
                Patched
              </button>
            </div>
          </div>

          <div className="ark-patch-header-actions">
            <div className="ark-patch-zoom-group">
              <button type="button" title="Zoom out" aria-label="Zoom out" onClick={() => canvasHandleRef.current?.zoomBy(0.82)}>
                <Minus size={14} />
              </button>
              <button type="button" className="ark-patch-zoom-readout" title="Reset to 100%" onClick={() => canvasHandleRef.current?.zoomTo(1)}>
                {zoomPct}%
              </button>
              <button type="button" title="Zoom in" aria-label="Zoom in" onClick={() => canvasHandleRef.current?.zoomBy(1.22)}>
                <Plus size={14} />
              </button>
              <button type="button" title="Fit image" aria-label="Fit image" onClick={() => canvasHandleRef.current?.fit()}>
                <Maximize2 size={13} />
              </button>
            </div>
            <button type="button" className="ark-patch-close-btn" onClick={minimizePatchStudio} aria-label="Close Patch Studio" title="Minimize Patch Studio (WIP kept)">
              <X size={16} />
            </button>
          </div>
        </header>

        <div className="ark-patch-workspace">
          {/* Unified slim left rail: auto-merging filled shapes + brush/eraser/lasso */}
          <nav className="ark-patch-rail" aria-label="Mask painting tools">
            <button
              type="button"
              className={tool === 'rect' ? 'is-active' : ''}
              title="Filled Rectangle (R) — auto-merges · Alt-drag to carve"
              aria-label="Filled rectangle"
              onClick={() => { setTool('rect'); setViewMode('mask'); }}
            >
              <Square size={17} />
            </button>
            <button
              type="button"
              className={tool === 'ellipse' ? 'is-active' : ''}
              title="Filled Ellipse (O) — auto-merges · Alt-drag to carve"
              aria-label="Filled ellipse"
              onClick={() => { setTool('ellipse'); setViewMode('mask'); }}
            >
              <Circle size={17} />
            </button>
            <button
              type="button"
              className={tool === 'brush' ? 'is-active' : ''}
              title="Brush (B) — paint mask · Alt to erase"
              aria-label="Mask brush"
              onClick={() => { setTool('brush'); setViewMode('mask'); }}
            >
              <Brush size={17} />
            </button>
            <button
              type="button"
              className={tool === 'eraser' ? 'is-active' : ''}
              title="Eraser (E) — erase mask"
              aria-label="Mask eraser"
              onClick={() => { setTool('eraser'); setViewMode('mask'); }}
            >
              <Eraser size={17} />
            </button>
            <button
              type="button"
              className={tool === 'lasso' ? 'is-active' : ''}
              title="Lasso fill (L) — trace & release · Alt to carve"
              aria-label="Lasso fill"
              onClick={() => { setTool('lasso'); setViewMode('mask'); }}
            >
              <Lasso size={17} />
            </button>
            <button
              type="button"
              className={tool === 'pan' ? 'is-active' : ''}
              title="Pan (H or hold Space)"
              aria-label="Pan canvas"
              onClick={() => setTool('pan')}
            >
              <Hand size={17} />
            </button>

            <span className="ark-patch-rail-sep" />

            <button
              type="button"
              title="Undo (Ctrl+Z)"
              aria-label="Undo mask stroke"
              disabled={historyMeta.undo === 0}
              onClick={handleUndo}
            >
              <Undo2 size={17} />
            </button>
            <button
              type="button"
              title="Redo (Ctrl+Y)"
              aria-label="Redo mask stroke"
              disabled={historyMeta.redo === 0}
              onClick={handleRedo}
            >
              <Redo2 size={17} />
            </button>
            <button
              type="button"
              className="danger"
              title="Clear mask"
              aria-label="Clear mask"
              onClick={handleClearMask}
            >
              <Trash2 size={17} />
            </button>
          </nav>

          {/* 120fps Center painting & blackout preview stage */}
          <PatchCanvas
            sourceImage={sourceLoad.image}
            maskCanvas={maskCanvasRef.current}
            maskVersion={maskVersion}
            previewCanvas={previewCanvas}
            viewMode={effectiveView}
            tool={tool}
            maskMode={session.maskMode}
            previewDim={session.previewDim}
            blackoutFill={session.blackoutFill}
            brushSize={session.brushSize}
            brushHardness={session.brushHardness}
            activeCropBox={session.activeCropBox}
            onMaskStrokeStart={pushUndoSnapshot}
            onMaskChange={handleMaskChanged}
            onZoomChange={setZoomPct}
            canvasRef={canvasHandleRef}
          />

          {/* Compact tabbed inspector */}
          <aside className="ark-patch-inspector">
            <div className="ark-patch-inspector-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={rightTab === 'mask'}
                className={rightTab === 'mask' ? 'is-active' : ''}
                onClick={() => setRightTab('mask')}
              >
                Mask &amp; Copy
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={rightTab === 'patch'}
                className={rightTab === 'patch' ? 'is-active' : ''}
                onClick={() => setRightTab('patch')}
              >
                Patch &amp; Blend{patchSrc ? ' ●' : ''}
              </button>
            </div>

            <div className="ark-patch-inspector-body">
              {rightTab === 'mask' ? (
                <>
                  <div className="ark-patch-card">
                    <div className="ark-patch-card-head">
                      <strong>Mask &amp; Blackout</strong>
                      <span className="ark-patch-hint">Alt carves · [ / ] size</span>
                    </div>

                    <div className="ark-patch-sliders">
                      <label>
                        <span><b>Preview darkness</b><em>{Math.round(session.previewDim * 100)}% (copy = 100%)</em></span>
                        <input
                          type="range"
                          min={0.35}
                          max={1}
                          step={0.05}
                          value={session.previewDim}
                          onChange={(e) => setPreviewDim(Number(e.target.value))}
                        />
                      </label>
                      <label>
                        <span><b>Brush size</b><em>{session.brushSize} px</em></span>
                        <input
                          type="range"
                          min={4}
                          max={256}
                          value={session.brushSize}
                          onChange={(e) => setBrush({ brushSize: Number(e.target.value) })}
                        />
                      </label>
                      <label>
                        <span><b>Brush hardness</b><em>{session.brushHardness}%</em></span>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={session.brushHardness}
                          onChange={(e) => setBrush({ brushHardness: Number(e.target.value) })}
                        />
                      </label>
                    </div>

                    <div className="ark-patch-tint-row">
                      <span>Export fill color</span>
                      <div className="ark-patch-tints">
                        {([
                          { fill: '#000000', label: 'Pure black (#000000)' },
                          { fill: '#808080', label: 'Neutral gray (#808080)' },
                          { fill: '#ffffff', label: 'Pure white (#ffffff)' },
                        ] as Array<{ fill: BlackoutFill; label: string }>).map(({ fill, label }) => (
                          <button
                            key={fill}
                            type="button"
                            className={`ark-patch-tint-dot ${session.blackoutFill === fill ? 'is-active' : ''}`}
                            style={{ background: fill }}
                            title={label}
                            aria-label={label}
                            onClick={() => setBlackoutFill(fill)}
                          />
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="ark-patch-card">
                    <div className="ark-patch-card-head">
                      <strong>Copy / Export (Hard Edges)</strong>
                    </div>
                    <div className="ark-patch-export-grid">
                      <button type="button" onClick={() => void copyMasked('blackout')}>
                        <Copy size={13} /> Copy masked (100% fill)
                      </button>
                      <button type="button" onClick={() => void copyCroppedRegion()}>
                        <Crop size={13} /> Copy tight crop (+{session.cropPaddingPct}% pad)
                      </button>
                      <div className="ark-patch-sliders" style={{ padding: '2px 0 4px' }}>
                        <label>
                          <span><b>Crop context margin</b><em>{session.cropPaddingPct}%</em></span>
                          <input
                            type="range"
                            min={0}
                            max={60}
                            step={5}
                            value={session.cropPaddingPct}
                            onChange={(e) => setCropPaddingPct(Number(e.target.value))}
                          />
                        </label>
                      </div>
                      <button type="button" onClick={() => void copyMasked('transparent')}>
                        <Copy size={13} /> Copy transparent cutout
                      </button>
                      <div className="ark-patch-export-row">
                        <button type="button" onClick={() => void exportMaskPng('masked')}>
                          <Download size={12} /> Masked PNG
                        </button>
                        <button type="button" onClick={() => void exportMaskPng('bw')}>
                          <Download size={12} /> B&amp;W Mask
                        </button>
                      </div>
                    </div>
                  </div>

                  <PatchReferenceSlot
                    referenceAssets={referenceAssets}
                    assets={assets}
                    onAdd={addReferenceAsset}
                    onRemove={removeReferenceAsset}
                    onToast={onToast}
                  />
                </>
              ) : (
                <>
                  <PatchSlot
                    patchSrc={patchSrc}
                    patchWidth={patchW}
                    patchHeight={patchH}
                    assets={assets}
                    onLoadDataUrl={(url) => {
                      setPatchDataUrl(url);
                      setViewMode('patched');
                    }}
                    onSelectAsset={(id) => {
                      setPatchAsset(id);
                      setViewMode('patched');
                    }}
                    onClear={() => {
                      setPatchDataUrl(undefined);
                      setViewMode('mask');
                    }}
                    onToast={onToast}
                  />

                  {session.activeCropBox && (
                    <div className="ark-patch-crop-badge">
                      <span>
                        <Crop size={12} /> Snapped to crop ({session.activeCropBox.width}×{session.activeCropBox.height})
                      </span>
                      <button type="button" onClick={() => setActiveCropBox(null)}>Full frame</button>
                    </div>
                  )}

                  <PatchCompatibility
                    sourceWidth={targetW}
                    sourceHeight={targetH}
                    patchWidth={patchW}
                    patchHeight={patchH}
                    fitMode={session.fitMode}
                    onApplyRecommendedFit={(mode) => setFitMode(mode)}
                  />

                  <div className="ark-patch-card" aria-label="Patch placement and seam blending">
                    <div className="ark-patch-card-head">
                      <strong>Placement &amp; Seam Blend</strong>
                      <button type="button" className="ark-patch-mini-btn" onClick={resetPatchPlacement}>
                        <RotateCcw size={11} /> Reset
                      </button>
                    </div>
                    <div className="ark-patch-fit-pills">
                      {(['exact', 'contain', 'cover', 'stretch'] as const).map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          className={session.fitMode === mode ? 'is-active' : ''}
                          onClick={() => setFitMode(mode)}
                        >
                          {mode}
                        </button>
                      ))}
                    </div>
                    <div className="ark-patch-sliders">
                      <label>
                        <span><b>Seam feather (patch-back only)</b><em>{session.feather} px</em></span>
                        <input
                          type="range"
                          min={0}
                          max={64}
                          value={session.feather}
                          onChange={(e) => setFeather(Number(e.target.value))}
                        />
                      </label>
                      <label>
                        <span><b>Scale</b><em>{Math.round(session.scale * 100)}%</em></span>
                        <input
                          type="range"
                          min={0.25}
                          max={2.5}
                          step={0.01}
                          value={session.scale}
                          onChange={(e) => setTransform({ scale: Number(e.target.value) })}
                        />
                      </label>
                      <label>
                        <span><b>Offset X</b><em>{Math.round(session.offsetX)} px</em></span>
                        <input
                          type="range"
                          min={-Math.max(200, Math.round(sourceW / 2))}
                          max={Math.max(200, Math.round(sourceW / 2))}
                          step={1}
                          value={session.offsetX}
                          onChange={(e) => setTransform({ offsetX: Number(e.target.value) })}
                        />
                      </label>
                      <label>
                        <span><b>Offset Y</b><em>{Math.round(session.offsetY)} px</em></span>
                        <input
                          type="range"
                          min={-Math.max(200, Math.round(sourceH / 2))}
                          max={Math.max(200, Math.round(sourceH / 2))}
                          step={1}
                          value={session.offsetY}
                          onChange={(e) => setTransform({ offsetY: Number(e.target.value) })}
                        />
                      </label>
                      <label>
                        <span><b>Opacity</b><em>{Math.round(session.opacity * 100)}%</em></span>
                        <input
                          type="range"
                          min={0.1}
                          max={1}
                          step={0.01}
                          value={session.opacity}
                          onChange={(e) => setTransform({ opacity: Number(e.target.value) })}
                        />
                      </label>
                    </div>
                  </div>

                  <div className="ark-patch-card" aria-label="Incoming patch tone match">
                    <div className="ark-patch-card-head">
                      <strong>Auto Color &amp; Tone Match</strong>
                      <span className="ark-patch-hint">Hold \ to blink</span>
                    </div>
                    <div className="ark-patch-fit-pills" role="group" aria-label="Auto color match algorithm">
                      {(
                        [
                          { id: 'off', label: 'Off', tip: 'No automatic color matching' },
                          { id: 'lab', label: 'OKLab', tip: 'Border-ring OKLab mean/std transfer (fast, kills color cast)' },
                          { id: 'mkl', label: 'MKL', tip: 'Monge-Kantorovich 3×3 covariance color transfer (fixes cross-channel tint)' },
                          { id: 'poisson', label: 'Poisson', tip: 'Harmonic membrane lighting match (eliminates directional seam gradients)' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          title={opt.tip}
                          className={(session.colorMatchMode ?? 'lab') === opt.id ? 'is-active' : ''}
                          onClick={() => setTransform({ colorMatchMode: opt.id })}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                    <div className="ark-patch-sliders">
                      {(session.colorMatchMode ?? 'lab') !== 'off' && (
                        <label>
                          <span><b>Match strength</b><em>{session.colorMatchStrength ?? 85}%</em></span>
                          <input
                            type="range"
                            min={0}
                            max={100}
                            step={1}
                            value={session.colorMatchStrength ?? 85}
                            onChange={(e) => setTransform({ colorMatchStrength: Number(e.target.value) })}
                          />
                        </label>
                      )}
                      <label>
                        <span><b>Brightness</b><em>{session.patchBrightness >= 0 ? `+${session.patchBrightness}` : session.patchBrightness}%</em></span>
                        <input
                          type="range"
                          min={-30}
                          max={30}
                          step={1}
                          value={session.patchBrightness}
                          onChange={(e) => setTransform({ patchBrightness: Number(e.target.value) })}
                        />
                      </label>
                      <label>
                        <span><b>Contrast</b><em>{session.patchContrast >= 0 ? `+${session.patchContrast}` : session.patchContrast}%</em></span>
                        <input
                          type="range"
                          min={-30}
                          max={30}
                          step={1}
                          value={session.patchContrast}
                          onChange={(e) => setTransform({ patchContrast: Number(e.target.value) })}
                        />
                      </label>
                      <label>
                        <span><b>Warmth</b><em>{session.patchWarmth >= 0 ? `+${session.patchWarmth}` : session.patchWarmth}</em></span>
                        <input
                          type="range"
                          min={-30}
                          max={30}
                          step={1}
                          value={session.patchWarmth}
                          onChange={(e) => setTransform({ patchWarmth: Number(e.target.value) })}
                        />
                      </label>
                    </div>
                  </div>
                </>
              )}
            </div>
          </aside>
        </div>

        <footer className="ark-patch-footer">
          <div className="ark-patch-footer-group">
            <button type="button" onClick={() => void copyMasked('blackout')}>
              <Copy size={14} /> Copy masked (100%)
            </button>
            <button type="button" onClick={() => void copyCroppedRegion()}>
              <Crop size={14} /> Copy tight crop
            </button>
            <button type="button" onClick={() => void quickPastePatch()}>
              <ClipboardPaste size={14} /> Paste patch
            </button>
            {statusMsg && (
              <span className={`ark-patch-status-pill is-${statusMsg.tone}`} role="status">
                {statusMsg.text}
              </span>
            )}
          </div>
          <div className="ark-patch-footer-group">
            <button type="button" onClick={handleApplyPatch} disabled={!patchLoad.image}>
              <Check size={14} /> Apply patch
            </button>
            <button
              type="button"
              className="primary"
              onClick={() => void handleSaveVariant()}
              disabled={saving || !patchLoad.image}
            >
              <Save size={14} /> {saving ? 'Saving…' : 'Save variant'}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
