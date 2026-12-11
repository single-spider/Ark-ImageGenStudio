import { useMemo, useState } from 'react';
import { Copy, FolderSearch, Trash2 } from 'lucide-react';
import { useAssetTags } from '../../lib/asset-tags';
import { writeClipboardPng } from '../../lib/clipboard-images';
import { imageElementToPngBlob } from './patch-raster';
import type { StudioAsset } from '../../types/studio';

interface PatchReferenceSlotProps {
  referenceAsset: StudioAsset | null;
  referenceImage: HTMLImageElement | null;
  assets: StudioAsset[];
  onSelect: (assetId: string) => void;
  onClear: () => void;
  onToast: (message: string, detail?: string) => void;
}

export function PatchReferenceSlot({
  referenceAsset,
  referenceImage,
  assets,
  onSelect,
  onClear,
  onToast,
}: PatchReferenceSlotProps) {
  const [picking, setPicking] = useState(false);
  const [search, setSearch] = useState('');
  const byAsset = useAssetTags((s) => s.byAsset);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return assets.slice(0, 24);
    return assets
      .filter((a) => {
        const tags = (byAsset[a.id] ?? []).join(' ');
        return `${a.title} ${a.vaultCategory ?? ''} ${tags} ${a.id}`.toLowerCase().includes(q);
      })
      .slice(0, 24);
  }, [assets, byAsset, search]);

  async function copyReference() {
    if (!referenceImage) {
      onToast('Reference still loading');
      return;
    }
    try {
      const blob = await imageElementToPngBlob(referenceImage);
      await writeClipboardPng(blob);
      onToast('Reference copied to clipboard', referenceAsset?.title);
    } catch (err) {
      onToast('Clipboard copy failed', String(err));
    }
  }

  const tags = referenceAsset ? byAsset[referenceAsset.id] ?? [] : [];

  return (
    <div className="ark-patch-slot" aria-label="Reference image slot">
      <div className="ark-patch-slot-head">
        <strong>Reference / Character</strong>
        {referenceAsset?.vaultCategory && (
          <span className="ark-patch-dims">{referenceAsset.vaultCategory}</span>
        )}
      </div>

      {referenceAsset ? (
        <div className="ark-patch-ref-card">
          <img src={referenceAsset.thumb || referenceAsset.src} alt={referenceAsset.title} />
          <div className="ark-patch-ref-meta">
            <strong>{referenceAsset.title}</strong>
            <span>{tags.length ? tags.slice(0, 4).join(', ') : 'No tags'}</span>
          </div>
        </div>
      ) : (
        <div className="ark-patch-slot-empty compact">No reference selected</div>
      )}

      <div className="ark-patch-slot-actions">
        <button type="button" onClick={() => setPicking((v) => !v)} aria-expanded={picking}>
          <FolderSearch size={13} /> {referenceAsset ? 'Change' : 'Choose reference'}
        </button>
        {referenceAsset && (
          <>
            <button type="button" onClick={() => void copyReference()}>
              <Copy size={13} /> Copy ref
            </button>
            <button type="button" className="danger" onClick={onClear} title="Clear reference" aria-label="Clear reference">
              <Trash2 size={13} />
            </button>
          </>
        )}
      </div>

      {picking && (
        <div className="ark-patch-picker-tray">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search character, vault, or tag..."
            aria-label="Search reference library"
          />
          <div className="ark-patch-picker-grid">
            {filtered.map((asset) => (
              <button
                key={asset.id}
                type="button"
                title={asset.title}
                onClick={() => {
                  onSelect(asset.id);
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
