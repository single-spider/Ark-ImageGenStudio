import type { MouseEvent } from 'react';
import { Bookmark, Check, Info, MoreHorizontal, Plus } from 'lucide-react';
import type { StudioAsset } from '../../types/studio';
import { libraryAspect, status, reviews, origin } from '../../lib/library';

interface LibraryTileProps {
  asset: StudioAsset;
  selected?: boolean;
  fullRes?: boolean;
  size?: 'mini' | 'full';
  multi?:boolean;
  onReference?:()=>void;
  workingCount?: number;
  priority?: boolean;
  onOpen: () => void;
  onInspect: () => void;
  onContextMenu: (event: MouseEvent<HTMLElement>) => void;
  onDoubleClick?: () => void;
}

export function LibraryTile({
  asset, multi,onReference,workingCount, selected = false, fullRes = false, size = 'mini', priority = false,
  onOpen, onInspect, onContextMenu, onDoubleClick,
}: LibraryTileProps) {
  return (
    <div
      className={`ark-library-tile ark-library-tile--${size} ${selected ? 'is-selected' : ''} ${fullRes ? 'is-focused' : ''}`}
      style={{ aspectRatio: libraryAspect(asset) }}
      onContextMenu={onContextMenu}
      data-asset-id={asset.id}
      draggable={size === 'mini'}
      onDragStart={event=>{if(size!=='mini')return;event.dataTransfer.setData('application/x-ark-asset-id',asset.id);event.dataTransfer.effectAllowed='copy';}}
    >
      <img src={fullRes ? asset.src : asset.thumb} alt="" loading={priority ? 'eager' : 'lazy'} decoding="async" draggable={false} />
      <button
        type="button"
        className="ark-tile-open"
        aria-label={size === 'full' ? `Inspect ${asset.title}; double-click to open in workspace` : `Preview ${asset.title} in Extra, double-click to focus`}
        onClick={onOpen}
        onDoubleClick={onDoubleClick}
      />
      <span className="origin-chip" title={reviews[status(asset)]}>{workingCount?("+"+workingCount+" · "):""}{origin(asset)==='working'?asset.assetType:origin(asset)}{asset.vaultCategory?' · '+asset.vaultCategory:''}</span>
      {['maybe','rejected','final'].includes(status(asset))&&<span className="rating-chip" data-rating={status(asset)}>{status(asset)==='final'?'★':reviews[status(asset)]}</span>}
      {asset.keeper && status(asset)!=='final' && (
        <span className="ark-tile-keeper" aria-label="Keeper" title="Keeper"><Bookmark size={12} fill="currentColor" /></span>
      )}
      {onReference&&<button className="tile-add" title="Add to references" aria-label={'Add reference '+asset.title} onClick={onReference}><Plus size={17}/></button>}
      {selected && multi && <span className="ark-tile-selected" aria-hidden="true"><Check size={13} /></span>}
      <button type="button" className="ark-tile-info" aria-label={`View detailed information for ${asset.title}`} title="Asset information" onClick={(event) => { event.stopPropagation(); onInspect(); }}><Info size={15} /></button>
      <button type="button" className="ark-tile-more" aria-label={`Actions for ${asset.title}`} title="More actions" onClick={(event) => { event.stopPropagation(); onContextMenu(event); }}><MoreHorizontal size={16} /></button>
    </div>
  );
}
