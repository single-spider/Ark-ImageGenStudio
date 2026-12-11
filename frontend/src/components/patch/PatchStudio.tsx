import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Brush, Check, ClipboardPaste, Copy, Download, Eraser, FlipHorizontal2,
  Hand, Lasso, Maximize2, Minus, Plus, Redo2, RotateCcw, Save, Trash2, Undo2, X,
} from 'lucide-react';
import { useCanvasImage } from '../canvas/useCanvasImage';
import { pastedImages, readClipboardImage, writeClipboardPng } from '../../lib/clipboard-images';
import { usePatchStudio, type MaskTint, type PatchTool } from '../../lib/patch-studio';
import type { StudioAsset } from '../../types/studio';
import { PatchCanvas, type PatchCanvasHandle, type PatchViewMode } from './PatchCanvas';
import { PatchCompatibility } from './PatchCompatibility';
import { PatchReferenceSlot } from './PatchReferenceSlot';
import { PatchSlot } from './PatchSlot';
import {
  canvasToPngBlob,
  compositePatch,
  finalizeMask,
  maskHasPixels,
  renderBlackWhiteMask,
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
    open, session, close, setReferenceAsset, setPatchAsset, setPatchDataUrl,
    setInvertMask, setFeather, setBrush, setFitMode, setTransform, setStatus,
    resetPatchPlacement,
  } = usePatchStudio();

  const [tool, setTool] = useState<PatchTool>('brush');
  const [rightTab, setRightTab] = useState<'mask' | 'patch'>('mask');
  const [viewMode, setViewMode] = useState<PatchViewMode>('mask');
  const [zoomPct, setZoomPct] = useState(100);
  const [maskVersion, setMaskVersion] = useState(0);
  const [previewCanvas, setPreviewCanvas] = useState<HTMLCanvasElement | null>(null);
  const [saving, setSaving] = useState(false);

  const canvasHandleRef = useRef<PatchCanvasHandle | null>(null);
  const maskCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const undoStackRef = useRef<ImageData[]>([]);
  const redoStackRef = useRef<ImageData[]>([]);
  const [historyMeta, setHistoryMeta] = useState({ undo: 0, redo: 0 });

  const sourceAsset = useMemo(
    () => assets.find((a) => a.id === session?.sourceAssetId) ?? null,
    [assets, session?.sourceAssetId],
  );
  const referenceAsset = useMemo(
    () => assets.find((a) => a.id === session?.referenceAssetId) ?? null,
    [assets, session?.referenceAssetId],
  );
  const patchAsset = useMemo(
    () => assets.find((a) => a.id === session?.patchAssetId) ?? null,
    [assets, session?.patchAssetId],
  );

  const patchSrc = session?.patchDataUrl ?? patchAsset?.src ?? null;
  const sourceLoad = useCanvasImage(sourceAsset?.src);
  const patchLoad = useCanvasImage(patchSrc ?? undefined);
  const refLoad = useCanvasImage(referenceAsset?.src);

  const sourceW = sourceLoad.image?.naturalWidth || sourceLoad.image?.width || 0;
  const sourceH = sourceLoad.image?.naturalHeight || sourceLoad.image?.height || 0;
  const patchW = patchLoad.image?.naturalWidth || patchLoad.image?.width || 0;
  const patchH = patchLoad.image?.naturalHeight || patchLoad.image?.height || 0;

  // Initialize / reset offscreen mask canvas whenever source image changes
  useEffect(() => {
    if (!open || !sourceW || !sourceH) return;
    const c = document.createElement('canvas');
    c.width = sourceW;
    c.height = sourceH;
    maskCanvasRef.current = c;
    undoStackRef.current = [];
    redoStackRef.current = [];
    setHistoryMeta({ undo: 0, redo: 0 });
    setMaskVersion((v) => v + 1);
    setViewMode('mask');
  }, [open, sourceAsset?.id, sourceW, sourceH]);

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
    setMaskVersion((v) => v + 1);
  }, []);

  const handleRedo = useCallback(() => {
    const mc = maskCanvasRef.current;
    const ctx = mc?.getContext('2d');
    if (!mc || !ctx || redoStackRef.current.length === 0) return;
    const current = ctx.getImageData(0, 0, mc.width, mc.height);
    const next = redoStackRef.current.pop()!;
    undoStackRef.current.push(current);
    ctx.putImageData(next, 0, 0);
    setHistoryMeta({ undo: undoStackRef.current.length, redo: redoStackRef.current.length });
    setMaskVersion((v) => v + 1);
  }, []);

  const handleClearMask = useCallback(() => {
    const mc = maskCanvasRef.current;
    const ctx = mc?.getContext('2d');
    if (!mc || !ctx) return;
    pushUndoSnapshot();
    ctx.clearRect(0, 0, mc.width, mc.height);
    setMaskVersion((v) => v + 1);
  }, [pushUndoSnapshot]);

  // Rebuild live composite preview whenever patch, mask, or placement changes
  useEffect(() => {
    const mc = maskCanvasRef.current;
    if (!open || !session || !sourceLoad.image || !patchLoad.image || !mc) {
      setPreviewCanvas(null);
      return;
    }
    const finalMask = finalizeMask(mc, session.invertMask, session.feather);
    const composited = compositePatch(sourceLoad.image, patchLoad.image, finalMask, {
      fitMode: session.fitMode,
      offsetX: session.offsetX,
      offsetY: session.offsetY,
      scale: session.scale,
      opacity: session.opacity,
    });
    setPreviewCanvas(composited);
  }, [
    open,
    session,
    sourceLoad.image,
    patchLoad.image,
    maskVersion,
  ]);

  // Keyboard shortcuts (ComfyUI / Photoshop conventions)
  useEffect(() => {
    if (!open || !session) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
        return;
      }
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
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
      if (k === 'b') setTool('brush');
      else if (k === 'e') setTool('eraser');
      else if (k === 'l') setTool('lasso');
      else if (k === 'h') setTool('pan');
      else if (k === 'i') setInvertMask(!session.invertMask);
      else if (event.key === '[') setBrush({ brushSize: Math.max(4, session.brushSize - 8) });
      else if (event.key === ']') setBrush({ brushSize: Math.min(256, session.brushSize + 8) });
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
    window.addEventListener('paste', onWindowPaste);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('paste', onWindowPaste);
    };
  }, [close, handleRedo, handleUndo, onToast, open, session, setBrush, setInvertMask, setPatchDataUrl]);

  if (!open || !session || !sourceAsset) return null;

  function buildExportMask(): HTMLCanvasElement | null {
    const mc = maskCanvasRef.current;
    if (!mc || !session) return null;
    if (!maskHasPixels(mc) && !session.invertMask) {
      // If user hasn't painted yet, warn instead of silently copying pure black
      onToast('Paint a mask first', 'Use Brush (B) or Lasso (L) on the canvas.');
      return null;
    }
    return finalizeMask(mc, session.invertMask, session.feather);
  }

  async function copyMasked(mode: 'blackout' | 'transparent') {
    if (!sourceLoad.image) return;
    const mask = buildExportMask();
    if (!mask) return;
    try {
      const masked = renderMaskedSource(sourceLoad.image, mask, mode);
      const blob = await canvasToPngBlob(masked);
      await writeClipboardPng(blob);
      onToast(
        mode === 'blackout' ? 'Masked image copied' : 'Transparent cutout copied',
        `${sourceW}×${sourceH} PNG`,
      );
    } catch (err) {
      onToast('Clipboard copy failed', String(err));
    }
  }

  async function exportMaskPng(kind: 'masked' | 'bw') {
    if (!sourceLoad.image || !sourceAsset) return;
    const mask = buildExportMask();
    if (!mask) return;
    try {
      const canvas = kind === 'bw'
        ? renderBlackWhiteMask(mask)
        : renderMaskedSource(sourceLoad.image, mask, 'blackout');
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
      const mask = finalizeMask(mc, session.invertMask, session.feather);
      const result = compositePatch(sourceLoad.image, patchLoad.image, mask, {
        fitMode: session.fitMode,
        offsetX: session.offsetX,
        offsetY: session.offsetY,
        scale: session.scale,
        opacity: session.opacity,
      });
      const blob = await canvasToPngBlob(result);
      const file = new File([blob], `${sourceAsset.id}_patched.png`, { type: 'image/png' });
      await onSaveVariant(file, sourceAsset.id, session.referenceAssetId);
      setStatus('patched');
      close();
    } catch (err) {
      onToast('Save variant failed', String(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="ark-patch-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Patch Studio"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="ark-patch-shell">
        <header className="ark-patch-header">
          <div className="ark-patch-title">
            <span className="ark-patch-kicker">PATCH STUDIO</span>
            <h2>{sourceAsset.title}</h2>
            {sourceW > 0 && <span className="ark-patch-dims">{sourceW}×{sourceH}</span>}
          </div>

          <div className="ark-patch-view-pill" role="tablist" aria-label="Canvas preview mode">
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'mask'}
              className={viewMode === 'mask' ? 'is-active' : ''}
              onClick={() => setViewMode('mask')}
            >
              Mask
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'original'}
              className={viewMode === 'original' ? 'is-active' : ''}
              onClick={() => setViewMode('original')}
            >
              Original
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'patched'}
              className={viewMode === 'patched' ? 'is-active' : ''}
              disabled={!previewCanvas}
              onClick={() => setViewMode('patched')}
            >
              Patched
            </button>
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
            <button type="button" className="ark-patch-close-btn" onClick={close} aria-label="Close Patch Studio">
              <X size={16} />
            </button>
          </div>
        </header>

        <div className="ark-patch-workspace">
          {/* ComfyUI MaskEditor-style slim left tool rail */}
          <nav className="ark-patch-rail" aria-label="Mask painting tools">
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
              title="Lasso fill (L) — trace & release to fill · Alt to erase"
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
              className={session.invertMask ? 'is-active' : ''}
              title="Invert mask (I)"
              aria-label="Invert mask"
              aria-pressed={session.invertMask}
              onClick={() => setInvertMask(!session.invertMask)}
            >
              <FlipHorizontal2 size={17} />
            </button>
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

          {/* Center painting & preview stage */}
          <PatchCanvas
            sourceImage={sourceLoad.image}
            maskCanvas={maskCanvasRef.current}
            maskVersion={maskVersion}
            previewCanvas={previewCanvas}
            viewMode={viewMode}
            tool={tool}
            brushSize={session.brushSize}
            brushHardness={session.brushHardness}
            maskOpacity={session.maskOpacity}
            maskTint={session.maskTint}
            invertMask={session.invertMask}
            onMaskStrokeStart={pushUndoSnapshot}
            onMaskChange={() => setMaskVersion((v) => v + 1)}
            onZoomChange={setZoomPct}
            canvasRef={canvasHandleRef}
          />

          {/* Compact tabbed inspector — no overflowing clipped panels */}
          <aside className="ark-patch-inspector">
            <div className="ark-patch-inspector-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={rightTab === 'mask'}
                className={rightTab === 'mask' ? 'is-active' : ''}
                onClick={() => setRightTab('mask')}
              >
                Mask &amp; Brush
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={rightTab === 'patch'}
                className={rightTab === 'patch' ? 'is-active' : ''}
                onClick={() => setRightTab('patch')}
              >
                Patch{patchSrc ? ' ●' : ''}
              </button>
            </div>

            <div className="ark-patch-inspector-body">
              {rightTab === 'mask' ? (
                <>
                  <div className="ark-patch-card">
                    <div className="ark-patch-card-head">
                      <strong>Brush &amp; Mask</strong>
                      <span className="ark-patch-hint">[ / ] size · Space pan</span>
                    </div>

                    <div className="ark-patch-sliders">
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
                        <span><b>Hardness</b><em>{session.brushHardness}%</em></span>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={session.brushHardness}
                          onChange={(e) => setBrush({ brushHardness: Number(e.target.value) })}
                        />
                      </label>
                      <label>
                        <span><b>Edge feather</b><em>{session.feather} px</em></span>
                        <input
                          type="range"
                          min={0}
                          max={64}
                          value={session.feather}
                          onChange={(e) => setFeather(Number(e.target.value))}
                        />
                      </label>
                      <label>
                        <span><b>Overlay opacity</b><em>{Math.round(session.maskOpacity * 100)}%</em></span>
                        <input
                          type="range"
                          min={0.1}
                          max={0.95}
                          step={0.05}
                          value={session.maskOpacity}
                          onChange={(e) => setBrush({ maskOpacity: Number(e.target.value) })}
                        />
                      </label>
                    </div>

                    <div className="ark-patch-tint-row">
                      <span>Mask tint</span>
                      <div className="ark-patch-tints">
                        {(['red', 'purple', 'cyan', 'black'] as MaskTint[]).map((tint) => (
                          <button
                            key={tint}
                            type="button"
                            className={`ark-patch-tint-dot tint-${tint} ${session.maskTint === tint ? 'is-active' : ''}`}
                            title={`${tint} overlay`}
                            aria-label={`${tint} mask tint`}
                            onClick={() => setBrush({ maskTint: tint })}
                          />
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="ark-patch-card">
                    <div className="ark-patch-card-head">
                      <strong>Export / Copy Masked</strong>
                    </div>
                    <div className="ark-patch-export-grid">
                      <button type="button" onClick={() => void copyMasked('blackout')}>
                        <Copy size={13} /> Copy blackout PNG
                      </button>
                      <button type="button" onClick={() => void copyMasked('transparent')}>
                        <Copy size={13} /> Copy transparent cutout
                      </button>
                      <button type="button" onClick={() => void exportMaskPng('masked')}>
                        <Download size={13} /> Save masked PNG
                      </button>
                      <button type="button" onClick={() => void exportMaskPng('bw')}>
                        <Download size={13} /> Save B&amp;W mask
                      </button>
                    </div>
                  </div>

                  <PatchReferenceSlot
                    referenceAsset={referenceAsset}
                    referenceImage={refLoad.image}
                    assets={assets}
                    onSelect={(id) => setReferenceAsset(id)}
                    onClear={() => setReferenceAsset(undefined)}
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

                  <PatchCompatibility
                    sourceWidth={sourceW}
                    sourceHeight={sourceH}
                    patchWidth={patchW}
                    patchHeight={patchH}
                    fitMode={session.fitMode}
                    onApplyRecommendedFit={(mode) => setFitMode(mode)}
                  />

                  <div className="ark-patch-card" aria-label="Patch placement and blending">
                    <div className="ark-patch-card-head">
                      <strong>Placement &amp; Blend</strong>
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
                        <span><b>Blend feather</b><em>{session.feather} px</em></span>
                        <input
                          type="range"
                          min={0}
                          max={64}
                          value={session.feather}
                          onChange={(e) => setFeather(Number(e.target.value))}
                        />
                      </label>
                      <label>
                        <span><b>Patch opacity</b><em>{Math.round(session.opacity * 100)}%</em></span>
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
                </>
              )}
            </div>
          </aside>
        </div>

        <footer className="ark-patch-footer">
          <div className="ark-patch-footer-group">
            <button type="button" onClick={() => void copyMasked('blackout')}>
              <Copy size={14} /> Copy masked image
            </button>
            <button type="button" onClick={() => void quickPastePatch()}>
              <ClipboardPaste size={14} /> Paste patch
            </button>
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
