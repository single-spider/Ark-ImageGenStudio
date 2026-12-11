import { useEffect, useMemo, useState } from 'react';
import {
  Check, Circle, Copy, Download, Eye, EyeOff, Layers, MousePointer2,
  RotateCcw, Save, Square, Trash2, X,
} from 'lucide-react';
import { useCanvasImage } from '../canvas/useCanvasImage';
import { writeClipboardPng, pastedImages } from '../../lib/clipboard-images';
import { usePatchStudio, type PatchTool } from '../../lib/patch-studio';
import type { StudioAsset } from '../../types/studio';
import { PatchCanvas } from './PatchCanvas';
import { PatchCompatibility } from './PatchCompatibility';
import { PatchReferenceSlot } from './PatchReferenceSlot';
import { PatchSlot } from './PatchSlot';
import {
  buildPatchMask,
  canvasToPngBlob,
  compositePatch,
  renderMaskedSource,
} from './patch-raster';
import './PatchStudio.css';

interface PatchStudioProps {
  assets: StudioAsset[];
  onSaveVariant: (file: File, sourceAssetId: string, referenceAssetId?: string) => Promise<void>;
  onToast: (message: string, detail?: string) => void;
}

export function PatchStudio({ assets, onSaveVariant, onToast }: PatchStudioProps) {
  const {
    open, session, close, setReferenceAsset, setPatchAsset, setPatchDataUrl,
    setShapes, addShape, updateShape, removeShape, setInvertMask, setFeather,
    setFitMode, setTransform, setStatus, resetPatchPlacement,
  } = usePatchStudio();

  const [tool, setTool] = useState<PatchTool>('rect');
  const [subtractMode, setSubtractMode] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showMaskOverlay, setShowMaskOverlay] = useState(true);
  const [showPatched, setShowPatched] = useState(false);
  const [previewCanvas, setPreviewCanvas] = useState<HTMLCanvasElement | null>(null);
  const [saving, setSaving] = useState(false);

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

  // Rebuild live composite preview whenever patch, mask, or placement changes
  useEffect(() => {
    if (!open || !session || !sourceLoad.image || !patchLoad.image) {
      setPreviewCanvas(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      const mask = await buildPatchMask(
        sourceW,
        sourceH,
        session.shapes,
        session.invertMask,
        session.feather,
      );
      if (cancelled) return;
      const composited = await compositePatch(sourceLoad.image!, patchLoad.image!, mask, {
        fitMode: session.fitMode,
        offsetX: session.offsetX,
        offsetY: session.offsetY,
        scale: session.scale,
        opacity: session.opacity,
      });
      if (!cancelled) setPreviewCanvas(composited);
    })();
    return () => {
      cancelled = true;
    };
  }, [
    open,
    session,
    sourceLoad.image,
    patchLoad.image,
    sourceW,
    sourceH,
  ]);

  // Keyboard shortcuts while Patch Studio is open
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
      if ((event.key === 'Delete' || event.key === 'Backspace') && selectedId) {
        event.preventDefault();
        removeShape(selectedId);
        setSelectedId(null);
      }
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
  }, [close, onToast, open, removeShape, selectedId, session, setPatchDataUrl]);

  if (!open || !session || !sourceAsset) return null;

  async function copyMasked(mode: 'blackout' | 'transparent') {
    if (!sourceLoad.image || !session) return;
    try {
      const mask = await buildPatchMask(
        sourceW,
        sourceH,
        session.shapes,
        session.invertMask,
        session.feather,
      );
      const masked = await renderMaskedSource(sourceLoad.image, mask, mode);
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

  async function exportMaskedPng() {
    if (!sourceLoad.image || !session || !sourceAsset) return;
    try {
      const mask = await buildPatchMask(
        sourceW,
        sourceH,
        session.shapes,
        session.invertMask,
        session.feather,
      );
      const masked = await renderMaskedSource(sourceLoad.image, mask, 'blackout');
      const blob = await canvasToPngBlob(masked);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${sourceAsset.id}_masked.png`;
      a.click();
      URL.revokeObjectURL(url);
      onToast('Masked PNG exported');
    } catch (err) {
      onToast('Export failed', String(err));
    }
  }

  function handleApplyPatch() {
    if (!patchLoad.image) {
      onToast('No replacement patch loaded', 'Paste or import a patch image first.');
      return;
    }
    setStatus('patched');
    setShowPatched(true);
    onToast('Patch preview applied');
  }

  async function handleSaveVariant() {
    if (!sourceLoad.image || !patchLoad.image || !session || !sourceAsset) {
      onToast('Load a replacement patch first');
      return;
    }
    setSaving(true);
    try {
      const mask = await buildPatchMask(
        sourceW,
        sourceH,
        session.shapes,
        session.invertMask,
        session.feather,
      );
      const result = await compositePatch(sourceLoad.image, patchLoad.image, mask, {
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
            <span className="section-kicker">PATCH STUDIO</span>
            <h2>{sourceAsset.title}</h2>
            {sourceW > 0 && <span className="ark-patch-dims">{sourceW}×{sourceH}</span>}
          </div>

          <div className="ark-patch-header-actions">
            {previewCanvas && (
              <button
                type="button"
                className={showPatched ? 'is-active' : ''}
                onClick={() => setShowPatched((v) => !v)}
              >
                <Layers size={14} /> {showPatched ? 'Showing Patched' : 'Showing Original'}
              </button>
            )}
            <button type="button" onClick={close} aria-label="Close Patch Studio">
              <X size={16} />
            </button>
          </div>
        </header>

        <div className="ark-patch-body">
          <div className="ark-patch-left">
            <div className="ark-patch-toolbar" role="toolbar" aria-label="Mask selection tools">
              <button
                type="button"
                className={tool === 'select' ? 'is-active' : ''}
                onClick={() => setTool('select')}
                title="Select / move / resize shape"
              >
                <MousePointer2 size={14} /> Select
              </button>
              <button
                type="button"
                className={tool === 'rect' ? 'is-active' : ''}
                onClick={() => setTool('rect')}
                title="Draw rectangle mask"
              >
                <Square size={14} /> Rectangle
              </button>
              <button
                type="button"
                className={tool === 'ellipse' ? 'is-active' : ''}
                onClick={() => setTool('ellipse')}
                title="Draw ellipse mask"
              >
                <Circle size={14} /> Ellipse
              </button>

              <span className="ark-patch-sep" />

              <button
                type="button"
                className={subtractMode ? 'is-warn' : ''}
                onClick={() => setSubtractMode((v) => !v)}
                aria-pressed={subtractMode}
                title="Subtract new shapes from mask"
              >
                {subtractMode ? '− Subtract' : '+ Add'}
              </button>
              <button
                type="button"
                className={session.invertMask ? 'is-active' : ''}
                onClick={() => setInvertMask(!session.invertMask)}
                aria-pressed={session.invertMask}
              >
                Invert mask
              </button>
              <label className="ark-patch-feather">
                <span>Feather {session.feather}px</span>
                <input
                  type="range"
                  min={0}
                  max={64}
                  value={session.feather}
                  onChange={(e) => setFeather(Number(e.target.value))}
                />
              </label>

              <span className="ark-patch-sep" />

              <button
                type="button"
                onClick={() => setShowMaskOverlay((v) => !v)}
                aria-pressed={showMaskOverlay}
                title="Toggle mask overlay"
              >
                {showMaskOverlay ? <Eye size={14} /> : <EyeOff size={14} />} Overlay
              </button>
              {selectedId && (
                <button
                  type="button"
                  className="danger"
                  onClick={() => {
                    removeShape(selectedId);
                    setSelectedId(null);
                  }}
                >
                  <Trash2 size={14} /> Delete
                </button>
              )}
              {session.shapes.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setShapes([]);
                    setSelectedId(null);
                  }}
                >
                  Clear shapes
                </button>
              )}
            </div>

            <PatchCanvas
              sourceImage={sourceLoad.image}
              previewCanvas={previewCanvas}
              showPatched={showPatched}
              showMaskOverlay={showMaskOverlay}
              tool={tool}
              subtractMode={subtractMode}
              shapes={session.shapes}
              selectedId={selectedId}
              onSelectShape={setSelectedId}
              onAddShape={addShape}
              onUpdateShape={updateShape}
              onToolChange={setTool}
            />
          </div>

          <aside className="ark-patch-right">
            <PatchSlot
              patchSrc={patchSrc}
              patchWidth={patchW}
              patchHeight={patchH}
              assets={assets}
              onLoadDataUrl={(url) => {
                setPatchDataUrl(url);
                setShowPatched(true);
              }}
              onSelectAsset={(id) => {
                setPatchAsset(id);
                setShowPatched(true);
              }}
              onClear={() => {
                setPatchDataUrl(undefined);
                setShowPatched(false);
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

            <div className="ark-patch-slot" aria-label="Patch placement and blending">
              <div className="ark-patch-slot-head">
                <strong>Placement &amp; Blend</strong>
                <button
                  type="button"
                  className="ark-patch-mini-btn"
                  onClick={resetPatchPlacement}
                  title="Reset placement"
                >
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
                  <span>Scale {Math.round(session.scale * 100)}%</span>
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
                  <span>Offset X ({Math.round(session.offsetX)}px)</span>
                  <input
                    type="range"
                    min={-Math.max(200, sourceW / 2)}
                    max={Math.max(200, sourceW / 2)}
                    step={1}
                    value={session.offsetX}
                    onChange={(e) => setTransform({ offsetX: Number(e.target.value) })}
                  />
                </label>
                <label>
                  <span>Offset Y ({Math.round(session.offsetY)}px)</span>
                  <input
                    type="range"
                    min={-Math.max(200, sourceH / 2)}
                    max={Math.max(200, sourceH / 2)}
                    step={1}
                    value={session.offsetY}
                    onChange={(e) => setTransform({ offsetY: Number(e.target.value) })}
                  />
                </label>
                <label>
                  <span>Opacity {Math.round(session.opacity * 100)}%</span>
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

            <PatchReferenceSlot
              referenceAsset={referenceAsset}
              referenceImage={refLoad.image}
              assets={assets}
              onSelect={(id) => setReferenceAsset(id)}
              onClear={() => setReferenceAsset(undefined)}
              onToast={onToast}
            />
          </aside>
        </div>

        <footer className="ark-patch-footer">
          <div className="ark-patch-footer-group">
            <button type="button" onClick={() => void copyMasked('blackout')}>
              <Copy size={14} /> Copy masked image
            </button>
            <button type="button" onClick={() => void copyMasked('transparent')}>
              <Copy size={14} /> Copy transparent cutout
            </button>
            <button type="button" onClick={() => void exportMaskedPng()}>
              <Download size={14} /> Export masked PNG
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
