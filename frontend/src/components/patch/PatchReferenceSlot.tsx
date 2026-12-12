import { useMemo, useState } from 'react';
import { Copy, Plus, X } from 'lucide-react';
import { useAssetTags } from '../../lib/asset-tags';
import { writeClipboardPngPromise } from '../../lib/clipboard-images';
import { imageElementToPngBlob } from './patch-raster';
import type { StudioAsset } from '../../types/studio';

interface PatchReferenceSlotProps {
  referenceAssets: StudioAsset[];
  assets: StudioAsset[];
  onAdd: (assetId: string) => void;
  onRemove: (assetId: string) => void;
  onToast: (message: string, detail?: string) => void;
}

async function loadImageForCopy(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not load reference image.'));
    img.src = src;
  });
}

export function PatchReferenceSlot({
  referenceAssets,
  assets,
  onAdd,
  onRemove,
  onToast,
}: PatchReferenceSlotProps) {
  const [picking, setPicking] = useState(false);
  const [search, setSearch] = useState('');
  const byAsset = useAssetTags((s) => s.byAsset);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = q
      ? assets.filter((a) => {
          const tags = (byAsset[a.id] ?? []).join(' ');
          return `${a.title} ${a.vaultCategory ?? ''} ${tags} ${a.id}`.toLowerCase().includes(q);
        })
      : assets;
    return list.slice(0, 24);
  }, [assets, byAsset, search]);

  async function copyRef(asset: StudioAsset) {
    try {
      await writeClipboardPngPromise(async () => {
        const img = await loadImageForCopy(asset.src);
        return imageElementToPngBlob(img);
      });
      onToast('Reference copied', asset.title);
    } catch (err) {
      onToast('Clipboard copy failed', String(err));
    }
  }

  return (
    <div className="ark-patch-slot" aria-label="Pinned references">
      <div className="ark-patch-slot-head">
        <strong>Pinned References ({referenceAssets.length}/3)</strong>
        {referenceAssets.length < 3 && (
          <button
            type="button"
            className="ark-patch-mini-btn"
            onClick={() => setPicking((v) => !v)}
            aria-expanded={picking}
          >
            <Plus size={11} /> Pin ref
          </button>
        )}
      </div>

      {referenceAssets.length > 0 ? (
        <div className="ark-patch-ref-list">
          {referenceAssets.map((ref) => {
            const tags = byAsset[ref.id] ?? [];
            return (
              <div key={ref.id} className="ark-patch-ref-row">
                <img src={ref.thumb || ref.src} alt={ref.title} />
                <div className="ark-patch-ref-meta">
                  <strong>{ref.title}</strong>
                  <span>{ref.vaultCategory || (tags.length ? tags.slice(0, 2).join(', ') : 'Reference')}</span>
                </div>
                <button
                  type="button"
                  className="ark-patch-icon-mini"
                  title="Copy reference PNG"
                  aria-label={`Copy ${ref.title}`}
                  onClick={() => void copyRef(ref)}
                >
                  <Copy size={12} />
                </button>
                <button
                  type="button"
                  className="ark-patch-icon-mini danger"
                  title="Unpin reference"
                  aria-label={`Remove ${ref.title}`}
                  onClick={() => onRemove(ref.id)}
                >
                  <X size={12} />
                </button>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="ark-patch-slot-empty compact">
          Pin up to 3 character / anatomy refs for 1-click copy
        </div>
      )}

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
                  onAdd(asset.id);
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
