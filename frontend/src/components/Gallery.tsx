import {useAssetTags} from '../lib/asset-tags';
import { useCallback, useLayoutEffect, useRef, useMemo, useState } from 'react';
import type { ChangeEvent, MouseEvent } from 'react';
import { ImagePlus, Images, Maximize2, SlidersHorizontal, Search, X, ArrowDownUp, Grid2X2 } from 'lucide-react';
import { AssetActionMenu } from './library/AssetActionMenu';
import type { AssetMenuTarget } from './library/AssetActionMenu';
import { LibraryTile } from './library/LibraryTile';
import {photoLayout,reviews,type Review,type LibrarySort} from '../lib/library';
import {positions,results,useFilters} from '../lib/browse';
import type { StudioAsset } from '../types/studio';

interface GalleryProps {
  assets: StudioAsset[];
  activeId: string;
  selectedIds: string[];
  multiSelectMode: boolean;
  onToggleSelect: (id: string) => void;
  onStartMultiSelect: (id: string) => void;
  onSelect: (id: string) => void;
  onSetMain?: (id: string) => void;
  onInspect: (id: string) => void;
  onOpenFullLibrary: () => void;
  onFocusImage: (id:string) => void;
  onToggleKeeper: (id: string) => void;
  onCompare: (id: string) => void;
  onAddReference: (id: string) => void;
  onDelete: (id: string) => void;
  onImport: (file: File) => void;
  onSaveTags: (id:string,tags:string[])=>Promise<void>;
  vaultCategories?: Array<{ id: string; name: string; color: string }>;
  onSaveVaultCategory?: (id: string, category: string | null) => Promise<void>;
  onOpenPatchStudio?: (id: string) => void;
  onToast: (message: string, detail?: string) => void;
}

/**
 * Mini Library: an optional dense visual tray for quick workspace selection.
 * Full metadata is deliberately delegated to the Full Library inspector.
 */
export function Gallery({
  assets, activeId, selectedIds, multiSelectMode, onToggleSelect, onStartMultiSelect,
  onSelect, onSetMain, onInspect, onOpenFullLibrary, onFocusImage,
  onToggleKeeper, onCompare, onAddReference, onDelete, onImport, onToast, onSaveTags, vaultCategories, onSaveVaultCategory, onOpenPatchStudio,
}: GalleryProps) {
  const {scope,filters,update,switchTo}=useFilters();
  const {search,review,sort}=filters;
  const setSearch=(search:string)=>update({search});
  const tags=useAssetTags(s=>s.byAsset);
  const scroll=useRef<HTMLDivElement>(null);
  const key='mini'+scope+JSON.stringify(filters);
  useLayoutEffect(()=>{
    const node=scroll.current!;
    node.scrollTop=positions.get(key)??0;
    const remember=()=>positions.set(key,node.scrollTop);
    node.addEventListener('scroll',remember);
    return ()=>node.removeEventListener('scroll',remember);
  },[key]);
  const [size,setSize]=useState(()=>{
    try{return Number(localStorage.getItem('ark-explore-size'))||192;}catch{return 192;}
  });
  const [viewport,setViewport]=useState({width:700,height:800,top:0});
  const [filterOpen,setFilterOpen]=useState(false);
  const filterBox=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{
    const node=scroll.current!;
    const resize=()=>{
      if(node.clientWidth)setViewport({width:node.clientWidth,height:node.clientHeight,top:node.scrollTop});
    };
    const observer=new ResizeObserver(resize);
    observer.observe(node);resize();
    const outside=(e:PointerEvent)=>{if(!filterBox.current?.contains(e.target as Node))setFilterOpen(false);};
    document.addEventListener('pointerdown',outside);
    return ()=>{observer.disconnect();document.removeEventListener('pointerdown',outside);};
  },[]);
  const [menu, setMenu] = useState<AssetMenuTarget | null>(null);
  const dismissMenu = useCallback(() => setMenu(null), []);

  const visible=useMemo(()=>results(assets,scope,filters,tags),[assets,scope,filters,tags]);

  function importFile(event: ChangeEvent<HTMLInputElement>) {
    Array.from(event.target.files??[]).forEach(file=>onImport(file));
    event.target.value = '';
  }

  function openMenu(event: MouseEvent<HTMLElement>, id: string) {
    event.preventDefault();
    event.stopPropagation();
    setMenu({ id, x: event.clientX || event.currentTarget.getBoundingClientRect().right, y: event.clientY || event.currentTarget.getBoundingClientRect().top });
  }

  const menuAsset = assets.find((asset) => asset.id === menu?.id);

  const layout=useMemo(()=>photoLayout(visible,viewport.width,size),[visible,size,viewport.width]);
  const lastLayout=useRef({layout,key,width:viewport.width,size});
  useLayoutEffect(()=>{
    const previous=lastLayout.current;
    const node=scroll.current;
    if(node&&key===previous.key&&(previous.width!==viewport.width||previous.size!==size)&&viewport.top>0){
      const anchor=previous.layout.cells.find(c=>c.top+c.height>viewport.top);
      if(anchor){
        const next=layout.cells[anchor.index];
        if(next?.asset.id===anchor.asset.id){
          node.scrollTop=next.top+(viewport.top-anchor.top)*next.height/anchor.height;
        }
      }
    }
    lastLayout.current={layout,key,width:viewport.width,size};
  },[layout,key,viewport.width,size]);
  const chips=[review&&reviews[review],filters.vault,filters.kind,filters.model];
  const fields=['review','vault','kind','model'] as const;
  return (
    <aside className="photo-archive" aria-label="Library drawer" onKeyDown={e=>{
      if(!multiSelectMode&&!menu&&!filterOpen&&visible.length&&!(e.target as HTMLElement).closest('input,select,textarea')&&['ArrowLeft','ArrowRight'].includes(e.key)){
        e.preventDefault();
        const index=visible.findIndex(a=>a.id===activeId);
        const next=layout.cells[Math.max(0,Math.min(visible.length-1,index+(e.key==='ArrowRight'?1:-1)))];
        onSelect(next.asset.id);
        if(next.top<viewport.top||next.top+next.height>viewport.top+viewport.height)
          scroll.current?.scrollTo({top:Math.max(0,next.top-(viewport.height-next.height)/2)});
      }
      if(e.key==='Escape'&&filterOpen){e.preventDefault();setFilterOpen(false);}
    }}>
      <header>
        <h2>Library</h2><span>{visible.length.toLocaleString()} images</span>
        <label className="archive-search"><Search size={16}/><input type="search" aria-label="Search library drawer" placeholder="Search your collection" value={search} onChange={e=>setSearch(e.target.value)}/>
          {search?<button onClick={()=>setSearch('')} title="Clear search"><X size={14}/></button>:<kbd>Ctrl K</kbd>}</label>
        <label className="archive-import" title="Import images"><ImagePlus size={18}/><input type="file" multiple accept="image/*" aria-label="Import images" onChange={importFile}/></label>
        <button title="Full library (G)" aria-label="Open Full Library" onClick={()=>{
          const first=layout.cells.find(c=>c.top+c.height>viewport.top);
          if(first)positions.set('expand',first.index);
          onOpenFullLibrary();
        }}><Maximize2 size={16}/></button>
      </header>
      <div className="archive-tools">
        <nav>{([['all','All'],['generations','Generated'],['imports','Source'],['vault','Vault'],['working','Working'],['others','Others'],['recent','Recent']] as const).map(([id,label])=>
          <button key={id} aria-pressed={scope===id} onClick={()=>switchTo(id)}>{label}</button>)}</nav>
        <div ref={filterBox} className="archive-filter">
          <button title="Filter collection" aria-expanded={filterOpen} onClick={()=>setFilterOpen(!filterOpen)}><SlidersHorizontal size={15}/><span>Filters</span></button>
          {filterOpen&&<div className="archive-pop">
            <label>Review<select value={review} onChange={e=>update({review:e.target.value as Review|''})}>
              <option value="">All ratings</option>{Object.entries(reviews).map(([id,label])=><option key={id} value={id}>{label}</option>)}
            </select></label>
            {scope==='working'?<label>Type<select value={filters.kind} onChange={e=>update({kind:e.target.value})}>
              <option value="">All working files</option>{['temporary','annotation','crop','mask','composition'].map(id=><option key={id}>{id}</option>)}</select></label>:
              <label>Category<select value={filters.vault} onChange={e=>update({vault:e.target.value})}><option value="">All categories</option>
              {vaultCategories?.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
            <label>Model<select value={filters.model} onChange={e=>update({model:e.target.value})}><option value="">All models</option>
              {[...new Set(assets.map(a=>a.model))].map(m=><option key={m}>{m}</option>)}</select></label>
            <button onClick={()=>switchTo(scope,true)}>Reset filters</button>
          </div>}
        </div>
        <label className="archive-sort"><ArrowDownUp size={15}/><select aria-label="Sort library drawer" value={sort} onChange={e=>update({sort:e.target.value as LibrarySort})}>
          <option value="newest">Newest</option><option value="oldest">Oldest</option><option value="title">Title</option><option value="model">Model</option>
        </select></label>
        <label className="archive-scale" title="Thumbnail size"><Grid2X2 size={14}/><input type="range" min={115} max={420} step={1} value={size} aria-label="Thumbnail size" onChange={e=>{
          const value=Number(e.target.value);setSize(value);try{localStorage.setItem('ark-explore-size',String(value));}catch{/* optional */}
        }}/></label>
      </div>
      {chips.some(Boolean)&&<div className="archive-chips">{chips.map((v,i)=>v&&<button key={fields[i]} onClick={()=>update({[fields[i]]:''})}>{v}<X size={12}/></button>)}</div>}
      <div ref={scroll} className="archive-scroll" onScroll={e=>{const top=e.currentTarget.scrollTop;setViewport(v=>({...v,top}));}}>
        {visible.length?<div style={{position:'relative',height:layout.height}}>
          {layout.cells.map(({asset,index,top,left,width,height})=>{
            if(top+height<viewport.top-500||top>viewport.top+viewport.height+500)return null;
            return <div className="archive-cell" key={asset.id} style={{top,left,width,height}}>
              <LibraryTile asset={asset} size="mini" priority={index<8}
                selected={multiSelectMode?selectedIds.includes(asset.id):activeId===asset.id}
                multi={multiSelectMode} onReference={()=>onAddReference(asset.id)}
                onOpen={()=>multiSelectMode?onToggleSelect(asset.id):onSelect(asset.id)}
                onDoubleClick={()=>{if(!multiSelectMode)onFocusImage(asset.id);}}
                onInspect={()=>onInspect(asset.id)} onContextMenu={e=>openMenu(e,asset.id)}/>
            </div>;
          })}
        </div>:<div className="gallery-empty"><Images size={26}/><strong>No matching images</strong>
          <button onClick={()=>switchTo('all',true)}>View all images</button></div>}
      </div>
      {menu && menuAsset && (
        <AssetActionMenu
          asset={menuAsset} position={menu} onDismiss={dismissMenu}
          onSelect={onStartMultiSelect}
          onOpen={onSelect} onSetMain={onSetMain} onInspect={onInspect}
          onCompare={onCompare} onAddReference={onAddReference}
          onToggleKeeper={onToggleKeeper} onDelete={onDelete} onToast={onToast} onSaveTags={onSaveTags}
          vaultCategories={vaultCategories} onSaveVaultCategory={onSaveVaultCategory}
          onOpenPatchStudio={onOpenPatchStudio}
        />
      )}
    </aside>
  );
}
