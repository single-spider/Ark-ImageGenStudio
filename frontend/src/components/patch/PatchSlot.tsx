import { useMemo, useState } from 'react';
import type { ChangeEvent, ClipboardEvent } from 'react';
import { ClipboardPaste, FolderSearch, Trash2, Upload } from 'lucide-react';
import { pastedImages, readClipboardImage } from '../../lib/clipboard-images';
import type { StudioAsset } from '../../types/studio';

interface PatchSlotProps {
  patchSrc: string | null;
  patchWidth: number;
  patchHeight: number;
  assets: StudioAsset[];
  onLoadDataUrl: (dataUrl: string, label?: string) => void;
  onSelectAsset: (assetId: string) => void;
  onClear: () => void;
  onToast: (message: string, detail?: string) => void;
}

export function PatchSlot({
  patchSrc,
  patchWidth,
  patchHeight,
  assets,
  onLoadDataUrl,
  onSelectAsset,
  onClear,
  onToast,
}: PatchSlotProps) {
  const [picking, setPicking] = useState(false);
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return assets.slice(0, 24);
    return assets
      .filter((a) => `${a.title} ${a.prompt} ${a.id}`.toLowerCase().includes(q))
      .slice(0, 24);
  }, [assets, search]);

  function loadFile(file: File) {
    const reader = new FileReader();
    reader.onload = () => {
      onLoadDataUrl(String(reader.result), file.name);
      onToast('Patch image loaded', file.name);
    };
    reader.readAsDataURL(file);
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (file) loadFile(file);
    event.target.value = '';
  }

  function handlePaste(event: ClipboardEvent<HTMLDivElement>) {
    const files = pastedImages(event.clipboardData);
    if (files.length > 0) {
      event.preventDefault();
      loadFile(files[0]);
    }
  }

  async function handleClipboardButton() {
    try {
      const file = await readClipboardImage();
      if (!file) {
        onToast('Clipboard contains no image', 'Copy an image or use Ctrl+V / Import.');
        return;
      }
      loadFile(file);
    } catch {
      onToast('Clipboard read blocked', 'Focus this panel and press Ctrl+V or import a file.');
    }
  }

  return (
    <div className="ark-patch-slot" tabIndex={0} onPaste={handlePaste} aria-label="Replacement patch slot">
      <div className="ark-patch-slot-head">
        <strong>Replacement Patch</strong>
        {patchWidth > 0 && patchHeight > 0 && (
          <span className="ark-patch-dims">{patchWidth}×{patchHeight}</span>
        )}
      </div>

      <div className="ark-patch-slot-preview">
        {patchSrc ? (
          <img src={patchSrc} alt="Replacement patch preview" />
        ) : (
          <div className="ark-patch-slot-empty">
            Paste (Ctrl+V), import a file, or pick from library
          </div>
        )}
      </div>

      <div className="ark-patch-slot-actions">
        <button type="button" onClick={() => void handleClipboardButton()}>
          <ClipboardPaste size={13} /> Paste patch
        </button>
        <label className="ark-patch-file-btn">
          <Upload size={13} /> Import
          <input type="file" accept="image/*" onChange={handleFileChange} />
        </label>
        <button type="button" onClick={() => setPicking((v) => !v)} aria-expanded={picking}>
          <FolderSearch size={13} /> Library
        </button>
        {patchSrc && (
          <button type="button" className="danger" onClick={onClear} title="Clear patch" aria-label="Clear patch">
            <Trash2 size={13} />
          </button>
        )}
      </div>

      {picking && (
        <div className="ark-patch-picker-tray">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search library for patch..."
            aria-label="Search library for patch"
          />
          <div className="ark-patch-picker-grid">
            {filtered.map((asset) => (
              <button
                key={asset.id}
                type="button"
                title={asset.title}
                onClick={() => {
                  onSelectAsset(asset.id);
                  setPicking(false);
                }}
              >
                <img src={asset.thumb || asset.src} alt={asset.title} loading="lazy" />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
