import {useAssetTags} from '../../lib/asset-tags';
import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { Bookmark, CheckSquare, Copy, GitCompareArrows, ImagePlus, Images, Layers, Pin, Trash2, X } from 'lucide-react';
import type { StudioAsset } from '../../types/studio';

export interface AssetMenuTarget {
  id: string;
  x: number;
  y: number;
}

interface AssetActionMenuProps {
  asset: StudioAsset;
  position: AssetMenuTarget;
  onDismiss: () => void;
  onSelect?: (id: string) => void;
  onSaveTags?: (id:string,tags:string[])=>Promise<void>;
  onOpenPatchStudio?: (id: string) => void;
  canvasActions?: {copy:()=>void;save:()=>void;extra:()=>void;paste:()=>void};
  onOpen: (id: string) => void;
  onSetMain?: (id: string) => void;
  onInspect: (id: string) => void;
  onCompare: (id: string) => void;
  onAddReference: (id: string) => void;
  onToggleKeeper: (id: string) => void;
  onDelete: (id: string) => void;
  onToast: (message: string, detail?: string) => void;
}

export function AssetActionMenu({
  asset, position, onDismiss, onSelect, onOpen, onSetMain, onInspect, onCompare, canvasActions,
  onAddReference, onToggleKeeper, onDelete, onToast, onSaveTags, onOpenPatchStudio,
}: AssetActionMenuProps) {
  const ref = useRef<HTMLDivElement>(null);
  const tags=useAssetTags(s=>s.byAsset[asset.id]);
  const setTags=useAssetTags(s=>s.setTags);
  const [editingTags,setEditingTags]=useState(false);
  const [savingTags,setSavingTags]=useState(false);
  const [tagText,setTagText]=useState((tags??[]).join(', '));
  const originalFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    originalFocus.current = document.activeElement as HTMLElement;
    ref.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();
    const handlePointer = (event: globalThis.PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) onDismiss();
    };
    const handleKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onDismiss();
        originalFocus.current?.focus();
      }
    };
    document.addEventListener('pointerdown', handlePointer, true);
    document.addEventListener('keydown', handleKey, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointer, true);
      document.removeEventListener('keydown', handleKey, true);
    };
  }, [onDismiss]);

  function keys(event: KeyboardEvent<HTMLDivElement>) {
    if(event.target instanceof HTMLInputElement)return;
    const items = Array.from(ref.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? []);
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
        : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      items[next]?.focus();
    }
  }

  async function saveTags(){
    if(savingTags)return;
    setSavingTags(true);
    try { if(onSaveTags)await onSaveTags(asset.id,tagText.split(','));else setTags(asset.id,tagText.split(','));
      onToast('Tags saved');onDismiss();
    } catch { /* caller reports the failure; keep the draft available */ }
    finally {setSavingTags(false);}
  }

  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(asset.prompt);
      onToast('Prompt copied', asset.title);
    } catch {
      onToast('Clipboard unavailable', 'Allow clipboard access in this browser.');
    }
  }

  function act(callback: () => void) {
    onDismiss();
    callback();
  }

  return createPortal(
    <div
      ref={ref}
      role="menu"
      aria-label={`Actions for ${asset.title}`}
      className="ark-asset-menu"
      style={{ left: Math.max(8, Math.min(position.x, window.innerWidth - 235)), top: Math.max(8, Math.min(position.y, window.innerHeight - (canvasActions ? 480 : 375))) }}
      onKeyDown={keys}
    >
      <div className="ark-asset-menu-head"><span>{asset.title}</span><button type="button" aria-label="Close actions" onClick={onDismiss}><X size={13}/></button></div>
      {canvasActions&&<>
        <button type="button" role="menuitem" onClick={()=>act(canvasActions.copy)}><Copy size={15}/> Copy image</button>
        <button type="button" role="menuitem" onClick={()=>act(canvasActions.save)}><Images size={15}/> Save image as PNG</button>
        <button type="button" role="menuitem" onClick={()=>act(canvasActions.extra)}><Images size={15}/> Open in Extra image</button>
        <button type="button" role="menuitem" onClick={()=>act(canvasActions.paste)}><ImagePlus size={15}/> Paste image</button>
        <div className="ark-asset-menu-sep"/>
      </>}
      <button type="button" role="menuitem" aria-expanded={editingTags} onClick={()=>setEditingTags(v=>!v)}><Bookmark size={15}/> Edit asset tags{tags?.length?' ('+tags.length+')':''}</button>
      {editingTags&&<div className="ark-asset-tag-editor"><label>Comma-separated tags<input aria-label="Asset tags" autoFocus value={tagText} onChange={e=>setTagText(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();void saveTags();}}}/></label><button type="button" disabled={savingTags} onClick={()=>void saveTags()}>{savingTags?'Saving…':'Save tags'}</button><small>Search using tag: followed by a tag name.</small></div>}
      {onSelect && (
        <button type="button" role="menuitem" onClick={() => act(() => onSelect(asset.id))}><CheckSquare size={15}/> Select (Multi-select)</button>
      )}
      <button type="button" role="menuitem" onClick={() => act(() => onOpen(asset.id))}><Images size={15}/> Open in Extra image</button>
      {onSetMain && (
        <button type="button" role="menuitem" onClick={() => act(() => onSetMain(asset.id))}><Images size={15}/> Set as Main image</button>
      )}
      {onOpenPatchStudio && (
        <button type="button" role="menuitem" onClick={() => act(() => onOpenPatchStudio(asset.id))}><Layers size={15}/> Open in Patch Studio</button>
      )}
      <button type="button" role="menuitem" onClick={() => act(() => onInspect(asset.id))}><Images size={15}/> Asset details</button>
      <button type="button" role="menuitem" onClick={() => act(() => onCompare(asset.id))}><GitCompareArrows size={15}/> Compare with main</button>
      <button type="button" role="menuitem" onClick={() => act(() => onAddReference(asset.id))}><Pin size={15}/> Pin to reference</button>
      <button type="button" role="menuitem" onClick={() => act(() => onToggleKeeper(asset.id))}><Bookmark size={15}/> {asset.keeper ? 'Remove Keeper' : 'Mark as Keeper'}</button>
      <button type="button" role="menuitem" onClick={() => { onDismiss(); void copyPrompt(); }}><Copy size={15}/> Copy prompt</button>
      <div className="ark-asset-menu-sep" />
      <button type="button" role="menuitem" className="danger" onClick={() => act(() => onDelete(asset.id))}><Trash2 size={15}/> Move to Garbage Bin</button>
    </div>,
    document.body,
  );
}
