import {useAssetTags} from '../lib/asset-tags';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, KeyboardEvent, MouseEvent } from 'react';
import {
  ArrowUpDown, Bookmark, CalendarDays, ChevronRight, Copy, Folder,
  FolderOpen, GitCompareArrows, ImagePlus, Images, Info, Layers, Layers3,
  LayoutGrid, Maximize2, Search, Sparkles, Trash2, X,
} from 'lucide-react';
import { AssetActionMenu } from './library/AssetActionMenu';
import type { AssetMenuTarget } from './library/AssetActionMenu';
import { LibraryTile } from './library/LibraryTile';
import { LineagePacksView } from './library/LineagePacksView';
import { origin, reviews, status, reviewKeys, type Review, resolveLibraryAssetId } from '../lib/library';
import type { LibraryScope, LibrarySort } from '../lib/library';
import { solveOrganicMasonry } from '../lib/organicMasonry';
import type { StudioAsset } from '../types/studio';

import {positions,results,useFilters} from '../lib/browse';
import {ReviewButtons,ReviewSession,type Rate} from './library/Review';

interface FullLibraryProps {
  onClearSelection:()=>void;
  onSelectUnused:(items:StudioAsset[])=>void;
  reopenMarks:(asset:StudioAsset)=>void;
  rate:Rate;
  onSaveWorking:(asset:StudioAsset)=>void;
  assets: StudioAsset[];
  scratchpadAssets: StudioAsset[];
  trashAssets: StudioAsset[];
  activeId: string;
  initialInspectId?: string | null;
  selectedIds: string[];
  multiSelectMode: boolean;
  onToggleSelect: (id: string) => void;
  onStartMultiSelect: (id: string) => void;
  onSpaceChange?: (space: 'scratchpad' | 'trash' | null) => void;
  onEmptyTrash: () => void;
  onClose: () => void;
  onSelect: (id: string) => void;
  onSetMain?: (id: string) => void;
  onCompare: (id: string) => void;
  onAddReference: (id: string) => void;
  onToggleKeeper: (id: string) => void;
  onDelete: (id: string) => void;
  onImport: (file: File) => void;
  onSaveTags: (id:string,tags:string[])=>Promise<void>;
  vaultCategories: {id:string;name:string;color:string}[];
  onSaveVaultCategory: (id:string,category:string|null)=>Promise<void>;
  onOpenPatchStudio?: (id: string) => void;
  onToast: (message: string, detail?: string) => void;
}

const views: Array<{ id: LibraryScope; label: string; icon: typeof Images }> = [
  { id:'generations',label:'Generated',icon:Sparkles },
  { id:'imports',label:'Source',icon:ImagePlus },
  { id:'others',label:'Others',icon:Folder },
  { id:'working',label:'Working',icon:Layers },
  { id:'all',label:'All images',icon:Images },
  { id:'recent',label:'Recently added',icon:CalendarDays },
  { id:'vault',label:'Reference Vault',icon:Bookmark },
];

function hasMarks(id:string){
  try{return localStorage.getItem('ark-canvas-snapshot-v1:working:'+id)!==null;}catch{return false;}
}
const GAP = 6;

export function FullLibrary({
  onClearSelection,onSelectUnused,reopenMarks,rate,onSaveWorking,assets, scratchpadAssets, trashAssets, activeId, initialInspectId,
  selectedIds, multiSelectMode, onToggleSelect, onStartMultiSelect, onSpaceChange, onEmptyTrash, onClose,
  onSelect, onSetMain, onCompare, onAddReference, onToggleKeeper,
  onDelete, onImport, onToast, onSaveTags, vaultCategories,onSaveVaultCategory, onOpenPatchStudio,
}: FullLibraryProps) {
  const {scope,filters,update,switchTo}=useFilters();
  const {model,collection,sort,review,vault:vaultFilter}=filters;
  const [specialSpace,setSpecialSpace]=useState<'scratchpad'|'trash'|null>(null);
  const [specialSearch,setSpecialSearch]=useState('');
  const search=specialSpace?specialSearch:filters.search;
  const setSearch=(search:string)=>specialSpace?setSpecialSearch(search):update({search});
  const setSort=(sort:LibrarySort)=>update({sort});
  const [savingVault,setSavingVault]=useState(false);
  const [session,setSession]=useState<StudioAsset[]|null>(null);
  const tags=useAssetTags(s=>s.byAsset);
  const [groupBy,setGroupBy]=useState<'flat'|'date'|'batch'|'project'>(sort==='title'||sort==='model'?'flat':'date');
  const [viewMode, setViewMode] = useState<'grid' | 'stacks'>('grid');
  const [tileSize, setTileSize] = useState<number>(() => {
    try {
      const saved = Number(window.localStorage.getItem('ark-full-tile-size'));
      return Number.isFinite(saved) && saved >= 120 && saved <= 360 ? saved : 210;
    } catch {
      return 210;
    }
  });
  const [inspectorOpen, setInspectorOpen] = useState(Boolean(initialInspectId));
  const [inspectedId, setInspectedId] = useState<string | null>(initialInspectId ?? null);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [reflowing, setReflowing] = useState(false);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(760);
  const [menu, setMenu] = useState<AssetMenuTarget | null>(null);
  const [viewportWidth, setViewportWidth] = useState(940);


  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const dismissMenu = useCallback(() => setMenu(null), []);

  const catalog = specialSpace === 'scratchpad' ? scratchpadAssets : specialSpace === 'trash' ? trashAssets : assets;
  const tagCounts=useMemo(()=>{const counts=new Map<string,{name:string;count:number}>();for(const asset of assets)for(const name of tags[asset.id]??[]){const key=name.toLowerCase();const entry=counts.get(key);if(entry)entry.count++;else counts.set(key,{name,count:1});}return [...counts.values()].sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name));},[assets,tags]);
  const models = useMemo(() => [...new Set(assets.map((asset) => asset.model))].sort(), [assets]);
  const catalogById = useMemo(() => new Map(catalog.map((asset) => [asset.id, asset])), [catalog]);
  const matches=useMemo(()=>results(catalog,scope,{...filters,search},tags,!!specialSpace),[catalog,scope,filters,search,tags,specialSpace]);
  const groups=useMemo(()=>{
    const buckets=new Map<string,{label:string;items:StudioAsset[]}>();
    const mode=viewMode==='stacks'||(groupBy==='date'&&sort!=='newest'&&sort!=='oldest')?'flat':groupBy;
    const today=new Date(),yesterday=new Date();
    yesterday.setDate(today.getDate()-1);
    const formatter=new Intl.DateTimeFormat(undefined,{day:'numeric',month:'long',year:'numeric'});
    for(const a of matches){
      let key='',label='';
      if(mode==='date'){
        const date=new Date(a.timestamp??a.createdAt);
        key=date.toDateString();
        label=key===today.toDateString()?'Today':key===yesterday.toDateString()?'Yesterday':
          Number.isNaN(date.valueOf())?'Undated':formatter.format(date);
      }else if(mode==='batch'){
        key=a.batchId??'none';
        label=a.batchId?'Batch '+a.batchId.slice(0,6)+' · '+(a.prompt||a.title):'No batch recorded';
      }else if(mode==='project'){
        key=(tags[a.id]??[]).find(t=>/^project:.+/i.test(t))?.slice(8).trim()||'No project';
        label=key;
      }
      if(!buckets.has(key))buckets.set(key,{label,items:[]});
      buckets.get(key)!.items.push(a);
    }
    return [...buckets.values()];
  },[matches,groupBy,viewMode,tags,sort]);
  const visible=useMemo(()=>groups.flatMap(g=>g.items),[groups]);
  const linked=useMemo(()=>{
    const groups=new Map<string,StudioAsset[]>();
    for(const a of assets)if(a.parentId&&origin(a)==='working'){
      const group=groups.get(a.parentId)??[];
      group.push(a);groups.set(a.parentId,group);
    }
    return groups;
  },[assets]);

  const selected = useMemo(() => catalogById.get(inspectedId ?? '')
    ?? assets.find((asset) => asset.id === resolveLibraryAssetId(inspectedId ?? ''))
    ?? null, [assets, catalogById, inspectedId]);

  const availableWidth = Math.max(340, viewportWidth - 30);
  const compactScroll = scrollTop > 36;
  const columns = Math.max(2, Math.min(9, Math.floor(availableWidth / tileSize)));
  const focusIdx = useMemo(() => (focusedId ? visible.findIndex((a) => a.id === focusedId) : -1), [focusedId, visible]);

  const masonry = useMemo(() => {
    let totalH=0,offset=0;
    const headers:{y:number;label:string}[]=[];
    const rects=[];
    for(const group of groups){
      if(group.label){
        headers.push({y:totalH,label:group.label+' · '+group.items.length});
        totalH+=36;
      }
      const res=solveOrganicMasonry(group.items,focusIdx-offset,new Map(),availableWidth,columns,GAP);
      for(const r of res.rects)rects.push({...r,y:r.y+totalH});
      totalH+=res.totalH+GAP;
      offset+=group.items.length;
    }
    return {totalH,rects,headers};
  }, [groups, focusIdx, availableWidth, columns]);

  useEffect(() => {
    setReflowing(true);
    const timer = window.setTimeout(() => setReflowing(false), 450);
    return () => window.clearTimeout(timer);
  }, [focusedId, columns]);

  useEffect(() => {
    const element = scrollerRef.current;
    if (!element) return;
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect?.width) setViewportWidth(rect.width);
      if (rect?.height) setViewportHeight(rect.height);
    });
    observer.observe(element);
    setViewportWidth(element.clientWidth);
    setViewportHeight(element.clientHeight);
    const onScroll = () => setScrollTop(element.scrollTop);
    element.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      observer.disconnect();
      element.removeEventListener('scroll', onScroll);
    };
  }, [inspectorOpen]);

  useEffect(() => {
    onSpaceChange?.(specialSpace);
  }, [specialSpace, onSpaceChange]);

  const initialAnchor=useRef<string|undefined>(initialInspectId??matches[positions.get('expand')??-1]?.id);
  const scrollKey='full'+groupBy+viewMode+(specialSpace??scope)+JSON.stringify(filters)+search;
  useEffect(()=>{
    const node=scrollerRef.current;
    if(!node)return;
    const index=visible.findIndex(a=>a.id===initialAnchor.current);
    positions.delete('expand');
    initialAnchor.current=undefined;
    node.scrollTop=index>=0?Math.max(0,(masonry.rects[index]?.y??0)-36):positions.get(scrollKey)??0;
    setScrollTop(node.scrollTop);
    const remember=()=>positions.set(scrollKey,node.scrollTop);
    node.addEventListener('scroll',remember);
    return ()=>node.removeEventListener('scroll',remember);
  },[scrollKey]);
  useEffect(()=>{
    if(inspectedId&&!catalogById.has(inspectedId))setInspectedId(null);
  },[catalogById,inspectedId]);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const bodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    return () => {
      document.body.style.overflow = bodyOverflow;
      previous?.focus();
    };
  }, []);

  function selectScope(next: LibraryScope) {
    if(specialSpace)onClearSelection();
    setSpecialSpace(null);
    setInspectedId(null);
    setFocusedId(null);
    switchTo(next);
  }

  function beginReview(){
    const pool=multiSelectMode?visible.filter(a=>selectedIds.includes(a.id)):visible;
    if(pool.length)setSession(pool);
  }

  function inspect(id: string) {
    setInspectedId(id);
    setInspectorOpen(true);
  }

  function openWorkspace(id: string) {
    if(specialSpace){inspect(id);return;}
    (onSetMain??onSelect)(resolveLibraryAssetId(id));
    onClose();
  }

  function compareAsset(id: string) {
    onCompare(resolveLibraryAssetId(id));
    onClose();
  }

  function sendReference(id: string) {
    onAddReference(resolveLibraryAssetId(id));
    onToast('Sent to reference slot', 'The image is available in Studio Controls.');
  }

  function toggleKeeper(id: string) {
    onToggleKeeper(resolveLibraryAssetId(id));
  }

  function deletePreview(id: string) {
    onDelete(resolveLibraryAssetId(id));
    setInspectedId(null);
    setInspectorOpen(false);
  }

  function contextMenu(event: MouseEvent<HTMLElement>, id: string) {
    event.preventDefault();
    event.stopPropagation();
    if(specialSpace){onStartMultiSelect(id);return;}
    setMenu({ id, x: event.clientX || event.currentTarget.getBoundingClientRect().right, y: event.clientY || event.currentTarget.getBoundingClientRect().top });
  }

  function dialogKeys(event: KeyboardEvent<HTMLDivElement>) {
    if(session||document.querySelector('dialog[open]'))return;
    if(!specialSpace&&!menu&&!event.altKey&&!event.ctrlKey&&!event.metaKey&&!(event.target as HTMLElement).closest('input,textarea,select,[contenteditable=true]')){
      const rating=reviewKeys[event.key.toLowerCase()];
      if(event.key===' '&&!(event.target as HTMLElement).closest('button:not(.ark-tile-open)')){event.preventDefault();beginReview();return;}
      if((event.key==='ArrowRight'||event.key==='ArrowLeft')&&visible.length&&!multiSelectMode){
        event.preventDefault();
        const pos=visible.findIndex(a=>a.id===(inspectedId??activeId));
        const next=Math.max(0,Math.min(visible.length-1,pos+(event.key==='ArrowRight'?1:-1)));
        setFocusedId(null);
        inspect(visible[next].id);
        scrollerRef.current?.scrollTo({top:Math.max(0,masonry.rects[next].y-50)});
        return;
      }
      if(rating&&!event.repeat&&(multiSelectMode||(selected&&(inspectorOpen||visible.includes(selected))))){
        event.preventDefault();void rate(multiSelectMode?selectedIds:[selected!.id],rating);return;
      }
    }
    if (event.key === 'Escape' && !menu) {
      event.preventDefault();
      onClose();
    }
    if (event.key !== 'Tab' || !dialogRef.current) return;
    const nodes = Array.from(dialogRef.current.querySelectorAll<HTMLElement>(
      'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex="0"]',
    )).filter((node) => node.getBoundingClientRect().width > 0);
    if (!nodes.length) return;
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function importFile(event: ChangeEvent<HTMLInputElement>) {
    Array.from(event.target.files??[]).forEach(file=>onImport(file));
    setSpecialSpace(null);
    event.target.value = '';
  }

  async function copyPrompt(asset: StudioAsset) {
    try {
      await navigator.clipboard.writeText(asset.prompt);
      onToast('Prompt copied', asset.title);
    } catch {
      onToast('Clipboard unavailable', 'Allow clipboard access in this browser.');
    }
  }

  const menuAsset = catalog.find((asset) => asset.id === menu?.id);
  const realCount = assets.length;

  return (
    <div ref={dialogRef} className="ark-full-library" role="dialog" aria-modal="true" aria-label="Full Image Library" onKeyDown={dialogKeys}>
      {session&&<ReviewSession items={session} start={inspectedId??''} rate={rate} close={()=>setSession(null)}/>}
      <header className="ark-library-topbar">
        <div className="ark-library-mark"><Layers3 size={20}/></div>
        <div className="ark-library-brand"><span>ARK / ARCHIVE</span><strong>Image Library</strong></div>
        <div className="ark-library-breadcrumb"><ChevronRight size={13}/>{specialSpace === 'scratchpad' ? 'Scratchpad' : specialSpace === 'trash' ? 'Garbage Bin' : collection || views.find((view) => view.id === scope)?.label}<span>/</span>{visible.length} images</div>
        <div className="ark-library-topbar-spacer"/>
        <div className="ark-library-topbar-meta"><span className="status-dot"/> LOCAL STUDIO <span>·</span> {realCount} assets</div>
        <label className="ark-library-import">
          <ImagePlus size={16}/><span>Import image</span>
          <input type="file" multiple accept="image/*" onChange={importFile} aria-label="Import an image into library"/>
        </label>
        <button ref={closeRef} type="button" className="ark-library-close" onClick={onClose} title="Return to studio (Esc)" aria-label="Close Full Library"><X size={21}/></button>
      </header>

      <div className={`ark-library-shell ${inspectorOpen ? 'inspector-visible' : ''}`}>
        <nav className="ark-library-sidebar" aria-label="Library navigation">
          <div className="ark-sidebar-section-label">QUICK VIEWS</div>
          <div className="ark-sidebar-nav">
            {views.map(({ id, label, icon: Icon }) => (
              <button type="button" key={id} className={!specialSpace && scope === id ? 'active' : ''} onClick={() => selectScope(id)}>
                <Icon size={16}/><span>{label}</span>
              </button>
            ))}
          </div>

          {!specialSpace&&<>
            <div className="ark-sidebar-section-label">REVIEW</div>
            <div className="ark-sidebar-nav">
              {Object.entries(reviews).map(([id,name])=><button key={id} className={review===id?'active':''} onClick={()=>update({review:review===id?'':id as Review})}>
                <span>{name}</span><small>{Object.keys(reviewKeys).find(k=>reviewKeys[k]===id)?.toUpperCase()}</small>
              </button>)}
            </div>
            {scope==='working'?<>
              <div className="ark-sidebar-section-label">WORKING FILES</div>
              <div className="ark-sidebar-nav">{['temporary','annotation','mask','crop','composition'].map(kind=>
                <button key={kind} className={filters.kind===kind?'active':''} onClick={()=>update({kind:filters.kind===kind?'':kind})}><span style={{textTransform:'capitalize'}}>{kind}</span></button>)}</div>
            </>:<>
              <div className="ark-sidebar-section-label">REFERENCE CATEGORY</div>
              <div className="ark-sidebar-nav">{vaultCategories.map(c=><button key={c.id} className={vaultFilter===c.id?'active':''}
                onClick={()=>update({vault:vaultFilter===c.id?'':c.id})}><FolderOpen size={15} style={{color:c.color}}/><span>{c.name}</span></button>)}</div>
            </>}
          </>}
          <div className="ark-sidebar-section-label">STAGING &amp; BIN</div>
          <div className="ark-sidebar-nav">
            <button className={specialSpace==='scratchpad'?'active':''} onClick={()=>{onClearSelection();setSpecialSearch('');setSpecialSpace('scratchpad');setInspectedId(null);}}><Layers size={15}/>Scratchpad<small>{scratchpadAssets.length}</small></button>
            <button className={specialSpace==='trash'?'active':''} onClick={()=>{onClearSelection();setSpecialSearch('');setSpecialSpace('trash');setInspectedId(null);}}><Trash2 size={15}/>Garbage Bin<small>{trashAssets.length}</small></button>
          </div>
          {tagCounts.length>0&&<>
            <div className="ark-sidebar-section-label">ASSET TAGS</div>
            <div className="ark-sidebar-nav">{tagCounts.map(({name,count})=><button key={name} onClick={()=>setSearch(search==='tag:'+name?'':'tag:'+name)}><span>{name}</span><small>{count}</small></button>)}</div>
          </>}
          <div className="ark-sidebar-section-label">IMAGE ENGINES</div>
          <div className="ark-sidebar-nav ark-sidebar-models">
            {models.map((name) => (
              <button type="button" key={name} className={model === name ? 'active' : ''} onClick={() => { if(specialSpace)onClearSelection();setSpecialSpace(null);update({model:model===name?'':name}); }}>
                <Layers3 size={14}/><span>{name}</span>
              </button>
            ))}
          </div>
          <div className="ark-library-sidebar-foot"><Info size={15}/><span>Right-click any image → Select to enter multi-select mode.</span></div>
        </nav>

        <main className={`ark-library-main ${compactScroll ? 'is-scrolled' : ''}`}>
          <div className="ark-library-workhead">
            <div>
              <h1>{specialSpace === 'scratchpad' ? 'Scratchpad' : specialSpace === 'trash' ? 'Garbage Bin' : collection || model || views.find((view) => view.id === scope)?.label}</h1>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              {specialSpace === 'trash' && trashAssets.length > 0 && (
                <button type="button" className="ark-library-inspector-toggle" style={{ color: '#f87171', borderColor: 'rgba(248,113,113,0.35)' }} onClick={onEmptyTrash}>
                  <Trash2 size={15}/> Empty Bin ({trashAssets.length})
                </button>
              )}
              <button type="button" className="ark-library-inspector-toggle" onClick={() => {
                if (!inspectorOpen && !selected) setInspectedId(visible[0]?.id ?? null);
                setInspectorOpen((open) => !open);
              }}>
                <Info size={16}/>{inspectorOpen ? 'Hide details' : 'Show details'}
              </button>
            </div>
          </div>

          <div className="ark-library-tools">
            <label className="ark-library-global-search">
              <Search size={16}/>
              <input type="search" placeholder="Search images, prompts or tag:…" aria-label="Search Full Library" value={search} onChange={(event) => setSearch(event.target.value)}/>
              {search && <button type="button" title="Clear search" aria-label="Clear search" onClick={() => setSearch('')}><X size={15}/></button>}
            </label>
            <label className="ark-library-sort">
              <ArrowUpDown size={15}/>
              <select aria-label="Sort images" value={sort} onChange={event=>{const v=event.target.value as LibrarySort;if(groupBy==='date'&&['title','model'].includes(v))setGroupBy('flat');setSort(v);}}>
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
                <option value="title">By title</option>
                <option value="model">By model</option>
              </select>
            </label>
            <label className="ark-library-sort" title="Adjust tile size" style={{ gap: 8 }}>
              <LayoutGrid size={15}/>
              <input
                type="range"
                min={120}
                max={340}
                step={10}
                value={tileSize}
                aria-label="Tile size"
                onChange={(event) => {
                  const v = Number(event.target.value);
                  setTileSize(v);
                  try { window.localStorage.setItem('ark-full-tile-size', String(v)); } catch { /* optional */ }
                }}
                style={{ width: 88, accentColor: 'currentColor' }}
              />
              <span style={{ fontSize: 11, opacity: 0.75, minWidth: 34 }}>{tileSize}px</span>
            </label>
            <div className="ark-view-mode-switch" role="group" aria-label="Library view mode">
              <button
                type="button"
                className={viewMode === 'grid' ? 'active' : ''}
                onClick={() => setViewMode('grid')}
                title="Masonry grid view"
              >
                <LayoutGrid size={14} /> Grid
              </button>
              <button
                type="button"
                className={viewMode === 'stacks' ? 'active' : ''}
                onClick={() => setViewMode('stacks')}
                title="Lineage stacks view"
              >
                <Layers size={14} /> Stacks
              </button>
            </div>
            {compactScroll && (
              <button
                type="button"
                className="ark-library-inspector-toggle is-compact"
                title={inspectorOpen ? 'Hide details' : 'Show details'}
                onClick={() => {
                  if (!inspectorOpen && !selected) setInspectedId(visible[0]?.id ?? null);
                  setInspectorOpen((open) => !open);
                }}
              >
                <Info size={15}/>
              </button>
            )}
          </div>

          {!specialSpace&&<div className="review-strip">
            <button className="affirm" disabled={!visible.length} onClick={beginReview}>{multiSelectMode?'Review selection':'Review'}</button>
            <select aria-label="Group images" title="Use project:name tags for project groups" value={groupBy} onChange={e=>{if(e.target.value==='date'&&['title','model'].includes(sort))setSort('newest');setGroupBy(e.target.value as typeof groupBy);}}>
              <option value="flat">No groups</option><option value="date">By date</option>
              <option value="batch">By batch</option><option value="project">By project tag</option>
            </select>
            <span>{[review&&reviews[review],vaultFilter,filters.kind,model].filter(Boolean).join(' · ')||'All ratings'}</span>
            {scope==='working'&&<button onClick={()=>onSelectUnused(visible)} title="Select unlinked temporary files in this view for manual review">Select unused</button>}
            <button onClick={()=>{switchTo(scope,true);setInspectedId(null);}}>Reset filters</button>
          </div>}
          <div className="ark-library-grid-summary">
            <span><LayoutGrid size={14}/> {visible.length.toLocaleString()} IMAGES <span className="ark-library-summary-separator">/</span> {viewMode === 'stacks' ? 'LINEAGE PACKS' : `${columns} COLUMNS`}</span>
            <span>{viewMode === 'stacks' ? 'SCROLL OVER ANY STACK TO FLIP CARDS · CLICK TO EXPAND LINEAGE' : multiSelectMode ? 'MULTI-SELECT ACTIVE · CLICK IMAGES TO SELECT' : focusedId ? 'CLICK EXPANDED TILE TO COLLAPSE · DOUBLE-CLICK TO OPEN' : 'CLICK TO EXPAND IN-PLACE · DOUBLE-CLICK TO OPEN · RIGHT-CLICK FOR ACTIONS'}</span>
          </div>

          <div className="ark-library-scroller" ref={scrollerRef} tabIndex={0} aria-label="Scrollable image grid">
            {visible.length ? (
              viewMode === 'stacks' ? (
                <LineagePacksView
                  visible={visible}
                  allAssets={catalog}
                  activeId={activeId}
                  selectedIds={selectedIds}
                  multiSelectMode={multiSelectMode}
                  onToggleSelect={onToggleSelect}
                  onOpenWorkspace={openWorkspace}
                  onInspect={inspect}
                  onContextMenu={contextMenu}
                />
              ) : (
              <div className="ark-library-virtual-plane" style={{ height: masonry.totalH }}>
                {masonry.headers.map(h=>h.y>scrollTop-600&&h.y<scrollTop+viewportHeight+600&&<div key={h.y} className="group-title" style={{top:h.y}}>{h.label}</div>)}
                {visible.map((asset, index) => {
                  const r = masonry.rects[index];
                  if (!r) return null;
                  if (r.y + r.h < scrollTop - 600 || r.y > scrollTop + viewportHeight + 600) return null;
                  const isFocused = asset.id === focusedId;
                  return (
                    <div
                      className={`ark-library-virtual-cell ${reflowing ? 'is-reflowing' : ''}`}
                      key={asset.id}
                      style={{
                        left: r.x,
                        top: r.y,
                        width: r.w,
                        height: r.h,
                        zIndex: isFocused ? 6 : 1,
                      }}
                    >
                      <LibraryTile
                        asset={asset}
                        workingCount={linked.get(asset.id)?.length}
                        multi={multiSelectMode} onReference={specialSpace?undefined:()=>sendReference(asset.id)} size="full"
                        fullRes={isFocused}
                        selected={multiSelectMode ? selectedIds.includes(asset.id) : (inspectedId === asset.id || (!inspectedId && activeId === resolveLibraryAssetId(asset.id)))}
                        onOpen={() => {
                          if (multiSelectMode) {
                            onToggleSelect(asset.id);
                          } else {
                            setFocusedId((prev) => (prev === asset.id ? null : asset.id));
                            setInspectedId(asset.id);
                          }
                        }}
                        onInspect={() => inspect(asset.id)}
                        onDoubleClick={() => { if (!multiSelectMode) openWorkspace(asset.id); }}
                        onContextMenu={(event) => contextMenu(event, asset.id)}
                      />
                    </div>
                  );
                })}
              </div>
              )
            ) : (
              <div className="ark-library-empty">
                <Images size={32}/><h3>Nothing in this view</h3>
                <p>Try a different search, collection, or image engine.</p>
                <button type="button" onClick={() => { switchTo(scope,true);setSpecialSearch(''); }}>Clear all filters</button>
              </div>
            )}
          </div>

          <footer className="ark-library-footer">
            <span><span className="status-dot"/> {multiSelectMode ? `${selectedIds.length} selected · click tiles to toggle` : 'Local SQLite & Downloads/Images library'}</span>
            <span><Maximize2 size={13}/> {inspectorOpen ? 'Inspector active' : 'Image-only view'} <span className="ark-library-foot-dot">·</span> Esc to studio</span>
          </footer>
        </main>

        {inspectorOpen && (
          <aside className="ark-library-inspector" aria-label="Asset inspector">
            <div className="ark-inspector-heading"><span>IMAGE INSPECTOR</span><button type="button" title="Hide details" aria-label="Hide details panel" onClick={() => setInspectorOpen(false)}><X size={18}/></button></div>
            {selected ? (
              <div className="ark-inspector-scroll">
                <div className="ark-inspector-preview"><img src={selected.src} alt={selected.title}/></div>
                <div className="ark-inspector-title">
                  <span>SELECTED ASSET</span>
                  <h2>{selected.title}</h2>
                  {selected.keeper && <small><Bookmark size={13} fill="currentColor"/> Keeper</small>}
                </div>
                {!specialSpace&&<>
                  <ReviewButtons selected={status(selected)} rate={v=>void rate([selected.id],v)}/>
                  {origin(selected)==='working'&&<button className="affirm" onClick={()=>onSaveWorking(selected)}>Save copy to Source</button>}
                  {selected.parentId&&['mask','annotation'].includes(selected.assetType??'')&&hasMarks(selected.id)&&<button className="related" onClick={()=>reopenMarks(selected)}>Edit strokes on original</button>}
                  {selected.parentId&&catalogById.has(selected.parentId)&&<button className="related" onClick={()=>inspect(selected.parentId!)}>View original · {catalogById.get(selected.parentId)?.title}</button>}
                  {linked.get(selected.id)?.map(child=><button className="related" key={child.id} onClick={()=>inspect(child.id)}>{child.assetType} · {child.title}</button>)}
                </>}
                {specialSpace?<button className="affirm" onClick={()=>onStartMultiSelect(selected.id)}>Select for restore</button>:<div className="ark-inspector-primary-actions">
                  <button type="button" className="primary" onClick={() => openWorkspace(selected.id)}><Images size={15}/> Open in studio</button>
                  <button type="button" onClick={() => compareAsset(selected.id)} title="Compare with active canvas image"><GitCompareArrows size={16}/></button>
                  <button type="button" onClick={() => sendReference(selected.id)} title="Send to reference"><ImagePlus size={16}/></button>
                </div>}
                <div className="ark-inspector-section-heading">REFERENCE VAULT</div>
                <select aria-label="Reference vault category" style={{width:'100%',minHeight:34,color:'inherit',background:'var(--panel, #202024)',border:'1px solid var(--border, #414147)',borderRadius:6,padding:6}} disabled={savingVault||Boolean(specialSpace)} value={selected.vaultCategory??''} onChange={async event=>{const value=event.target.value||null;setSavingVault(true);try{await onSaveVaultCategory(selected.id,value);}catch{/* app reports error */}finally{setSavingVault(false);}}}>
                  <option value="">Unassigned</option>
                  {selected.vaultCategory&&!vaultCategories.some(c=>c.id===selected.vaultCategory)&&<option value={selected.vaultCategory}>{selected.vaultCategory}</option>}
                  {vaultCategories.map(category=><option key={category.id} value={category.id}>{category.name}</option>)}
                </select>
                <div className="ark-inspector-section-heading">TECHNICAL DETAILS</div>
                <dl className="ark-inspector-facts">
                  <div><dt>Model</dt><dd>{selected.model}</dd></div>
                  <div><dt>Aspect</dt><dd>{selected.ratio}</dd></div>
                  <div><dt>Seed</dt><dd>{selected.seed || 'Unknown'}</dd></div>
                  <div><dt>Created</dt><dd>{selected.createdAt}</dd></div>
                  <div><dt>Collection</dt><dd>{selected.collection}</dd></div>
                  <div><dt>Review</dt><dd>{reviews[status(selected)]}</dd></div>
                  {(tags[selected.id]??[]).length>0&&<div><dt>Tags</dt><dd>{tags[selected.id].join(', ')}</dd></div>}
                </dl>
                <div className="ark-inspector-section-heading">PROMPT <button type="button" title="Copy prompt" aria-label="Copy prompt" onClick={() => { void copyPrompt(selected); }}><Copy size={15}/></button></div>
                <p className="ark-inspector-prompt">{selected.prompt || 'No prompt recorded for this image.'}</p>
                <div className="ark-inspector-section-heading">IDENTIFIERS</div>
                <dl className="ark-inspector-ids">
                  <div><dt>Asset ID</dt><dd>{resolveLibraryAssetId(selected.id)}</dd></div>
                  {selected.parentId && <div><dt>Parent ID</dt><dd>{selected.parentId}</dd></div>}
                  {selected.lineageId && <div><dt>Lineage</dt><dd>{selected.lineageId}</dd></div>}
                </dl>
                {!specialSpace&&<div className="ark-inspector-secondary-actions">
                  <button type="button" onClick={() => toggleKeeper(selected.id)}><Bookmark size={15}/>{selected.keeper ? 'Remove Keeper' : 'Mark as Keeper'}</button>
                  <button type="button" className="danger" onClick={() => deletePreview(selected.id)}><Trash2 size={15}/> Move to Garbage Bin</button>
                </div>}
              </div>
            ) : (
              <div className="ark-inspector-placeholder"><Info size={27}/><strong>Choose an image</strong><span>Select a tile or press its information symbol to view its details here.</span></div>
            )}
          </aside>
        )}
      </div>

      {menu && menuAsset && (
        <AssetActionMenu
          asset={menuAsset} position={menu} onDismiss={dismissMenu}
          onSelect={onStartMultiSelect}
          onOpen={id=>{onSelect(id);onClose();}} onSetMain={onSetMain ? (id) => { onSetMain(id); onClose(); } : undefined} onInspect={inspect}
          onCompare={compareAsset} onAddReference={sendReference}
          onToggleKeeper={toggleKeeper} onDelete={deletePreview} onToast={onToast} onSaveTags={onSaveTags}
          vaultCategories={vaultCategories} onSaveVaultCategory={onSaveVaultCategory}
          onOpenPatchStudio={onOpenPatchStudio}
        />
      )}
    </div>
  );
}
