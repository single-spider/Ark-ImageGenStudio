import {readCanvasSnapshot,saveCanvasSnapshot,useCanvasDocuments} from './components/canvas/document';
import { Intake, type Choice, type Pending } from './components/library/Intake';
import { useBrowse } from './lib/browse';
import { origin, reviewKeys, type Review } from './lib/library';
import { pastedImages } from './lib/clipboard-images';
import { useRef } from 'react';
import {LibraryDrawer} from './components/LibraryDrawer';
import {normalizeTags,useAssetTags} from './lib/asset-tags';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle, Check, ChevronDown, CircleHelp, Eye, EyeOff, FolderOpen, Images,
  LayoutDashboard, Lock, Monitor, Palette, PanelRightClose, PanelRightOpen,
  RefreshCw, RotateCcw, Settings, Shield, Sparkles, Terminal, TestTube, X,
} from 'lucide-react';
import { Gallery } from './components/Gallery';
import { FullLibrary } from './components/FullLibrary';
import { MultiSelectBar } from './components/library/MultiSelectBar';
import { StudioControls } from './components/StudioControls';
import { Workspace } from './components/Workspace';
import { PatchStudio } from './components/patch/PatchStudio';
import { usePatchStudio } from './lib/patch-studio';
import { ArkWorkspaceGrid } from './components/ArkWorkspaceGrid';
import { initialReferences, mockAssets } from './data/mock';
import { recordPrompt } from './lib/prompt-history';
import {Maximize,Minimize,SlidersHorizontal} from 'lucide-react';
import { mockStudioApi } from './lib/api';
import { backendAssetToStudio } from './lib/backend-asset-mapper';
import { createBrowserBackend, createDesktopBackend, detectLocalBackend, nativeOpenFolder } from './lib/backend-client';
import type { BackendBootstrap, BackendJob, BackendWorkflowLog } from './lib/backend-types';
import type { BrowserBridgeConnection } from './lib/browser-bridge';
import { getLineage, getLineageWindow } from './lib/lineage';
import {
  SEEDREAM_MODELS,
  type AspectRatio, type ReferenceSlot, type StudioAsset, type StudioNotice, type StudioTheme,
  type WorkspaceTab, type WorkspaceTool,
} from './types/studio';

const defaultPrompt = 'An ancient forest after rainfall, soft shafts of amber light breaking through the canopy, fine atmospheric mist, deep emerald foliage, cinematic composition, exquisite natural texture, subtle film grain, rich shadow detail';

export default function App({ bridge = null }: { bridge?: BrowserBridgeConnection | null }) {
  const backend = useMemo(() => {
    if (bridge) return createBrowserBackend(bridge);
    const conn = detectLocalBackend();
    return conn ? createDesktopBackend(conn) : null;
  }, [bridge]);
  const isBrowserBridge = backend?.mode === 'browser-bridge';

  const [assets, setAssets] = useState<StudioAsset[]>(backend ? [] : mockAssets);
  const [storedCategories,setVaultCategories]=useState<BackendBootstrap['vault_categories']>([
    ['Characters','Characters'],['Creatures','Creatures'],['Poses','Poses'],['Anatomy','Anatomy & Details'],['Outfits','Outfits & Props'],['Styles','Styles & Lighting']
  ].map(([id,name],sort_order)=>({id,name,sort_order,icon:'folder',color:'#94a3b8'})));
  const vaultCategories=useMemo(()=>storedCategories.some(c=>c.id==='Environments')?storedCategories:
    [...storedCategories,{id:'Environments',name:'Environments',color:'#4ade80',icon:'mountain',sort_order:storedCategories.length}],[storedCategories]);
  const [activeId, setActiveId] = useState(mockAssets[0].id);
  const [compareId, setCompareId] = useState(mockAssets[1].id);
  const [references, setReferences] = useState<ReferenceSlot[]>(
    backend ? [] : initialReferences,
  );
  const [referencePreviewId, setReferencePreviewId] = useState(initialReferences[0]?.id ?? '');
  const [tab, setTab] = useState<WorkspaceTab>('main');
  const [tool, setTool] = useState<WorkspaceTool>('pan');
  const [zoom, setZoom] = useState(100);
  const [theme, setTheme] = useState<StudioTheme>(() => {
    try {
      const saved = localStorage.getItem('ark-surface-theme');
      if (saved === 'nocturne' && localStorage.getItem('ark-slate-theme-migrated') === 'true') return 'nocturne';
      return saved === 'mineral' || saved === 'ember' || saved === 'graphite' || saved === 'slate' || saved === 'graphite-black' ? saved : 'slate';
    } catch { return 'slate'; }
  });
  const [prompt, setPrompt] = useState(backend ? '' : defaultPrompt);
  const [negativePrompt, setNegativePrompt] = useState('Oversaturated, blurry, plastic textures, distorted geometry');
  const [model, setModel] = useState('Seedream 5.5');
  const [ratio, setRatio] = useState<AspectRatio>('3:4');
  const [resolution, setResolution] = useState('2K');
  const [seed, setSeed] = useState('');
  const [creativity, setCreativity] = useState(42);
  const [dryRun, setDryRun] = useState(false);
  const [batch, setBatch] = useState(1);
  const [jobs, setJobs] = useState<BackendJob[]>([]);
  const [workflowLogs, setWorkflowLogs] = useState<BackendWorkflowLog[]>([]);
  const [latestError, setLatestError] = useState<string | null>(null);
  const [logsOpen, setLogsOpen] = useState(false);
  const [rawConfig, setRawConfig] = useState<Record<string, unknown>>({});
  const [sorterLabel, setSorterLabel] = useState<string>('');
  const [privacyEnabled, setPrivacyEnabled] = useState<boolean>(() => {
    try { return window.localStorage.getItem('ark-privacy-enabled') !== 'false'; }
    catch { return true; }
  });
  const [covered, setCovered] = useState<boolean>(Boolean(backend) && (() => {
    try { return window.localStorage.getItem('ark-privacy-enabled') !== 'false'; }
    catch { return true; }
  })());
  const [appSettingsOpen, setAppSettingsOpen] = useState(false);
  const [showTopApiKey, setShowTopApiKey] = useState(false);
  const [topApiKey, setTopApiKey] = useState('');
  const [topBaseUrl, setTopBaseUrl] = useState('');
  const [topProEp, setTopProEp] = useState('');
  const [scratchpadAssets, setScratchpadAssets] = useState<StudioAsset[]>([]);
  const [trashAssets, setTrashAssets] = useState<StudioAsset[]>([]);
  const [fullLibSpace, setFullLibSpace] = useState<'scratchpad' | 'trash' | null>(null);
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [generating, setGenerating] = useState(false);
  const [generationModel, setGenerationModel] = useState('Seedream 5.5');
  const [notice, setNotice] = useState<StudioNotice | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [controlsOpen, setControlsOpen] = useState(() => { try { return localStorage.getItem('ark-controls-visible') !== 'false'; } catch { return true; } });
  useEffect(() => { try { localStorage.setItem('ark-controls-visible',String(controlsOpen)); } catch { /* optional */ } }, [controlsOpen]);
  const [miniLibraryOpen,setMiniLibraryOpen]=useState(false);
  const [previewRevision,setPreviewRevision]=useState(0);
  const [focusMode,setFocusMode]=useState(false);
  const [dockHost,setDockHost]=useState<HTMLDivElement|null>(null);
  function focusImage(id:string){
    openExtraAsset(id);setMiniLibraryOpen(false);setFocusMode(true);
  }
  const [miniLibrarySide] = useState<'left' | 'right'>(() => {
    try { return window.localStorage.getItem('ark-mini-library-side') === 'left' ? 'left' : 'right'; }
    catch { return 'right'; }
  });
  const [layoutEditing, setLayoutEditing] = useState(false);
  const [layoutReset, setLayoutReset] = useState(0);
  const [fullLibraryOpen, setFullLibraryOpen] = useState(false);
  const [libraryInspectId, setLibraryInspectId] = useState<string | null>(null);
  const [branchOriginId, setBranchOriginId] = useState<string | null>(null);
  const [extraId, setExtraId] = useState<string>('');

  const activeAsset = assets.find((asset) => asset.id === activeId) ?? assets[0] ?? {
    ...mockAssets[0], id: 'empty-library', src: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', thumb: '', title: 'No images in library', prompt: '', seed: 0, keeper: false,
  };
  const compareAsset = assets.find((asset) => asset.id === compareId) ?? assets[1] ?? activeAsset;
  const previewSlot = references.find((ref) => ref.id === referencePreviewId && ref.src) ?? references.find((ref) => ref.src);
  const referenceAsset: StudioAsset | null = previewSlot?.src ? (
    assets.find((asset) => asset.id === previewSlot.assetId || asset.src === previewSlot.src || asset.thumb === previewSlot.src)
    ?? { id: previewSlot.id, src: previewSlot.src, thumb: previewSlot.src, title: previewSlot.title, prompt: '', seed: 0, model: 'Reference image', createdAt: '', collection: 'References', ratio: '4:3', keeper: false }
  ) : null;
  const lineage = getLineage(assets, activeAsset).filter(a=>a.id===activeAsset.id||(origin(a)!=='working'&&a.curationState!=='rejected'));
  const visibleLineage = getLineageWindow(lineage, activeAsset.id);

  function toast(message: string, detail?: string) {
    setNotice({ id: Date.now(), message, detail, tone: 'success' });
  }

  const revision=useRef(0);
  const refreshBackendAssets = useCallback(async (selectNewest = false) => {
    if (!backend) return;
    const request=++revision.current;
    try {
      async function load(space:'all'|'scratchpad'|'trash'){
        const items=[];
        for(;;){
          const page=await backend!.listAssets({space,limit:1000,offset:items.length});
          items.push(...page.items);
          if(page.items.length<1000 || request!==revision.current)return {items};
        }
      }
      const [mainList,scratchList,trashList]=await Promise.all([load('all'),load('scratchpad'),load('trash')]);
      if(request!==revision.current)return;
      useAssetTags.getState().syncTags([...mainList.items,...scratchList.items,...trashList.items].map(item=>({id:item.id,tags:item.vault_tags??[]})));
      const mapped = mainList.items.map((item) => backendAssetToStudio(item, backend));
      setAssets(mapped);
      setScratchpadAssets(scratchList.items.map((item) => backendAssetToStudio(item, backend)));
      setTrashAssets(trashList.items.map((item) => backendAssetToStudio(item, backend)));
      if (mapped.length > 0) {
        setActiveId((prev) => (selectNewest || !mapped.some((a) => a.id === prev) ? (mapped.find(a=>origin(a)!=="working"&&a.curationState!=="rejected")??mapped[0]).id : prev));
        setCompareId((prev) => (mapped.some((a) => a.id === prev) ? prev : (mapped[1]?.id ?? mapped[0].id)));
      }
    } catch (err) {
      toast('Failed to load library', String(err));
    }
  }, [backend]);

  useEffect(() => {
    try { window.localStorage.setItem('ark-privacy-enabled', String(privacyEnabled)); }
    catch { /* optional */ }
  }, [privacyEnabled]);

  useEffect(() => {
    if (!backend) return;
    let active = true;
    void (async () => {
      try {
        const [boot, logRes] = await Promise.all([
          backend.bootstrap(),
          backend.listLogs().catch(() => ({ logs: [] as BackendWorkflowLog[] })),
          refreshBackendAssets(true),
        ]);
        if (!active) return;
        setRawConfig(boot.config || {});
        setVaultCategories(boot.vault_categories ?? []);
        setJobs(boot.jobs || []);
        setWorkflowLogs(logRes.logs || []);
        setTopApiKey(String(boot.config?.api_key ?? ''));
        setTopBaseUrl(String(boot.config?.base_url ?? ''));
        setTopProEp(String(boot.config?.pro_endpoint_id ?? ''));
        if (typeof boot.config?.model === 'string' && SEEDREAM_MODELS[boot.config.model]) {
          setModel(boot.config.model);
        }
        if (typeof (boot.sorter as { label?: string })?.label === 'string') {
          setSorterLabel(String((boot.sorter as { label: string }).label));
        }
      } catch (err) {
        toast('Backend connection failed', String(err));
      }
    })();

    const disconnect = backend.connectEvents((ev) => {
      if (ev.type === 'workflow_log') {
        const entry = ev.payload as unknown as BackendWorkflowLog;
        if (entry?.id) {
          setWorkflowLogs((prev) => [...prev.slice(-199), entry]);
        }
      } else if (ev.type === 'job_update') {
        const p = ev.payload as Partial<BackendJob> & { id?: string; status?: BackendJob['status']; error?: string | null };
        if (p.id) {
          setJobs((prev) => {
            const exists = prev.some((j) => j.id === p.id);
            const next = exists
              ? prev.map((j) => (j.id === p.id ? { ...j, ...p } : j))
              : [{ id: p.id!, status: p.status ?? 'queued', result_asset_id: p.result_asset_id ?? null, error: p.error ?? null, updated_at: p.updated_at ?? Date.now(), ...p }, ...prev];
            const stillRunning = next.some((j) => j.status === 'queued' || j.status === 'running');
            if (!stillRunning) setGenerating(false);
            return next.slice(0, 40);
          });
        }
        if (p.status === 'error') {
          const msg = p.error || 'Unknown generation error';
          setLatestError(msg);
          toast('Generation failed', msg);
        }
      } else if (ev.type === 'asset_added') {
        const p = ev.payload as { asset?: { id: string }; job_id?: string };
        void refreshBackendAssets(Boolean(p.job_id)).then(() => {
          if (p.job_id) {
            useBrowse.getState().switchTo('generations',true);
            if (p.asset?.id) {
              setActiveId(p.asset.id);
              setTab('main');
              setTool('pan');
            }
            toast('Generation complete', 'Added to your local library.');
          }
        });
      } else if(ev.type==='asset_updated'){
        const item=(ev.payload as {asset?:import('./lib/backend-types').BackendAsset}).asset;
        if(!item||['trash','scratchpad','archived'].includes(item.curation_state)){void refreshBackendAssets(false);return;}
        const mapped=backendAssetToStudio(item,backend);
        setAssets(list=>list.map(a=>a.id===mapped.id?mapped:a));
        useAssetTags.getState().setTags(item.id,item.vault_tags);
      } else if ( ev.type === 'asset_deleted' || ev.type === 'library_synced') {
        void refreshBackendAssets(false);
      }
    });
    return () => {
      active = false;
      disconnect();
    };
  }, [backend, refreshBackendAssets]);

  // Privacy cover on window blur + Ctrl+Shift+L in desktop mode
  useEffect(() => {
    if (!backend) return;
    const onBlur = () => {
      if (privacyEnabled) setCovered(true);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && e.code === 'KeyL') {
        e.preventDefault();
        setCovered(true);
      }
    };
    window.addEventListener('blur', onBlur);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [backend, privacyEnabled]);

  function selectUnused(pool:StudioAsset[]){
    const protectedIds=new Set([activeId,extraId,compareId,branchOriginId,...references.map(r=>r.assetId)]);
    for(const a of [...assets,...scratchpadAssets,...trashAssets]){
      for(const id of a.refIds??[])protectedIds.add(id);
      if(a.parentId)protectedIds.add(a.parentId);
    }
    for(const job of jobs)for(const id of job.ref_ids??[])protectedIds.add(id);
    const patch=usePatchStudio.getState().session;
    if(patch){
      protectedIds.add(patch.sourceAssetId);protectedIds.add(patch.patchAssetId);
      patch.referenceAssetIds.forEach(id=>protectedIds.add(id));
    }
    try{
      const board=JSON.parse(localStorage.getItem('ark-canvas-board-v1')??'{}');
      for(const node of board.nodes??[])protectedIds.add(node.assetId);
      const docs=useCanvasDocuments.getState().docs;
      const ids=pool.filter(a=>origin(a)==='working'&&a.assetType==='temporary'&&!protectedIds.has(a.id)
        &&!a.vaultCategory&&!a.keeper&&a.curationState!=='maybe'&&!useAssetTags.getState().byAsset[a.id]?.length
        &&['main','extra','reference'].every(tab=>!docs[tab+':'+a.id]?.past.length&&!localStorage.getItem('ark-canvas-snapshot-v1:'+tab+':'+a.id))).map(a=>a.id);
      setSelectedIds(ids);setMultiSelectMode(!!ids.length);
      toast(ids.length?'Review selected temporary files':'No unused temporary files',ids.length+' selected. Nothing was removed.');
    }catch{toast('Could not verify board links');}
  }

  function startMultiSelect(id: string) {
    setMultiSelectMode(true);
    setSelectedIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
  }

  function toggleSelectId(id: string) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function clearMultiSelect() {
    setMultiSelectMode(false);
    setSelectedIds([]);
  }

  async function moveSelectedTo(targetState: 'trash' | 'scratchpad' | 'restore') {
    if (!selectedIds.length) return;
    const ids = [...selectedIds];
    const idSet = new Set(ids);

    // Immediately remove from current UI views when moving to bin/scratchpad
    if (targetState === 'trash' || targetState === 'scratchpad') {
      const remaining = assets.filter((a) => !idSet.has(a.id));
      setAssets(remaining);
      setReferences((cur) =>
        cur.filter(r => !r.assetId || !idSet.has(r.assetId)),
      );
      if (idSet.has(activeId) && remaining[0]) setActiveId(remaining[0].id);
      if (idSet.has(compareId) && remaining[0]) setCompareId(remaining[1]?.id ?? remaining[0].id);
    }

    if(!backend){
      const moved=assets.filter(a=>idSet.has(a.id));
      if(targetState==='trash')setTrashAssets(list=>[...moved,...list]);
      if(targetState==='scratchpad')setScratchpadAssets(list=>[...moved,...list]);
      if(targetState==='restore'){
        setAssets(list=>[...[...scratchpadAssets,...trashAssets].filter(a=>idSet.has(a.id)),...list]);
        setScratchpadAssets(list=>list.filter(a=>!idSet.has(a.id)));
        setTrashAssets(list=>list.filter(a=>!idSet.has(a.id)));
      }
    }
    clearMultiSelect();

    if (backend) {
      try {
        await backend.batchPatch({ ids, curation_state: targetState });
        await refreshBackendAssets(false);
      } catch (err) {
        toast('Batch move failed', String(err));
        await refreshBackendAssets(false);
        return;
      }
    }

    toast(
      targetState === 'trash'
        ? `Moved ${ids.length} to Garbage Bin`
        : targetState === 'scratchpad'
          ? `Moved ${ids.length} to Scratchpad`
          : `Restored ${ids.length} to Library`,
    );
  }

  async function assignSelectedToVault(category: string | null) {
    if (!selectedIds.length) return;
    const ids = [...selectedIds];
    const idSet = new Set(ids);

    setAssets((current) =>
      current.map((a) => (idSet.has(a.id) ? { ...a, vaultCategory: category } : a)),
    );
    clearMultiSelect();

    if (backend) {
      try {
        await backend.batchPatch(
          category ? { ids, vault_category: category } : { ids, clear_vault: true },
        );
        await refreshBackendAssets(false);
      } catch (err) {
        toast('Batch vault update failed', String(err));
        await refreshBackendAssets(false);
        return;
      }
    }

    toast(category ? `Added ${ids.length} to ${category}` : `Removed ${ids.length} from Vault`);
  }

  async function handleEmptyTrash() {
    if (isBrowserBridge) { toast('Permanent deletion disabled', 'Use your local desktop app to empty the Garbage Bin.'); return; }
    if (!trashAssets.length) return;
    if (!window.confirm(`Permanently delete all ${trashAssets.length} images in Garbage Bin from disk?`)) return;
    if (backend) {
      try {
        await backend.emptyTrash();
        await refreshBackendAssets(false);
        toast('Garbage Bin emptied', 'Files permanently removed from disk.');
      } catch (err) {
        toast('Empty bin failed', String(err));
      }
    } else {
      setTrashAssets([]);
    }
  }

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 3900);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    try { window.localStorage.setItem('ark-mini-library-side', miniLibrarySide); }
    catch { /* Browser storage is optional. */ }
  }, [miniLibrarySide]);

  useEffect(() => {
    document.documentElement.dataset.arkTheme = theme;
    try { localStorage.setItem('ark-surface-theme', theme); localStorage.setItem('ark-slate-theme-migrated','true'); }
    catch { /* Storage is optional. */ }
  }, [theme]);

  function openFullLibrary(inspectId: string | null = null) {
    setLibraryInspectId(inspectId);
    setFullLibraryOpen(true);
  }

  function closeFullLibrary() {
    if(fullLibSpace)clearMultiSelect();
    setFullLibSpace(null);
    setFullLibraryOpen(false);
    setLibraryInspectId(null);
  }

  async function rate(ids:string[],value:Review){
    try{
      if(backend){
        if(ids.length===1)await backend.patchAsset(ids[0],{curation_state:value});
        else await backend.batchPatch({ids,curation_state:value});
      }
      const chosen=new Set(ids);
      setAssets(list=>list.map(a=>chosen.has(a.id)?{...a,curationState:value,keeper:value==='keeper'||value==='final'}:a));
      return true;
    }catch(e){toast('Review update failed',String(e));return false;}
  }

  function toggleKeeper(id:string){
    void rate([id],assets.find(a=>a.id===id)?.keeper?'draft':'keeper');
  }

  function selectAsset(id: string) {
    setActiveId(id);
    setTab('main');
    setTool('pan');
    setBranchOriginId(null);
  }

  function openExtraAsset(id: string) {
    setPreviewRevision(v=>v+1);
    setExtraId(id);
    setTab('extra');
    setTool('pan');
  }

  function compareWith(id: string) {
    setMiniLibraryOpen(false);
    const choice = id === activeId
      ? (lineage.find((asset) => asset.id !== activeId) ?? assets.find((asset) => asset.id !== activeId))
      : assets.find((asset) => asset.id === id);
    if (!choice) return toast('No comparison available', 'Add another image to compare.');
    setCompareId(choice.id);
    setTool('compare');
    setTab('main');
    toast('A/B comparison ready', `Comparing with ${choice.title}.`);
  }

  function branchFrom(id: string) {
    const asset = assets.find((item) => item.id === id);
    if (!asset) return;
    setActiveId(asset.id);
    setBranchOriginId(asset.id);
    setPrompt(asset.prompt);
    setTab('main');
    setTool('pan');
    toast('Branch ready', 'Edit the inherited prompt, then generate a mock child iteration.');
  }

  function attachReference(id: string, src: string, assetId?: string) {
    const max = SEEDREAM_MODELS[model]?.max_reference_images ?? 10;
    setReferences(current => {
      const existing = current.find(r => r.id === id);
      if (existing) return current.map(r => r.id === id ? { ...r, src, assetId, enabled: true } : r);
      if (current.length >= max) return current;
      return [...current, { id, title: 'Reference image', role: 'Reference', src, assetId, enabled: true }];
    });
  }

  function pickReference(slotId: string, asset: StudioAsset) {
    attachReference(slotId, asset.src, asset.id);
    setReferencePreviewId(slotId);
    setTab('reference');
    setTool('pan');
  }

  const [pending,setPending]=useState<Pending[]>([]);
  const currentId=tab==='extra'?extraId:tab==='reference'?referenceAsset?.id:activeId;
  function importReference(slot:string,file:File){
    setPending(q=>[...q,{file,slot}]);
  }

  async function ingest(item:Pending,choice:Choice){
    const {file,slot}=item;
    const {kind,category,parent,tags}=choice;
    const title=choice.name||file.name;
    let asset:StudioAsset;
    let reused=false;
    if(backend){
      const data=await new Promise<string>((resolve,reject)=>{
        const reader=new FileReader();
        reader.onload=()=>resolve(String(reader.result));
        reader.onerror=()=>reject(reader.error);
        reader.readAsDataURL(file);
      });
      const res=await backend.importAsset(data,title,category,parent,kind,tags,!choice.name&&!tags.length&&kind!=='version');
      asset=backendAssetToStudio(res.asset,backend);
      reused=!!res.reused;
      useAssetTags.getState().setTags(asset.id,res.asset.vault_tags);
    }else{
      const src=URL.createObjectURL(file),id='demo-import-'+crypto.randomUUID();
      const base=assets.find(a=>a.id===parent);
      const libraryCategory=kind==='version'?(base&&origin(base)==='generated'?'generated':'others'):['source','others'].includes(kind)?kind:'working';
      asset={id,src,thumb:src,title,prompt:'',seed:0,model:'Imported',timestamp:Date.now(),
        createdAt:new Date().toISOString().slice(0,10),collection:libraryCategory,libraryCategory,
        assetType:kind,vaultCategory:category,ratio:base?.ratio??'4:3',keeper:false,lineageId:base?.lineageId??parent??id,parentId:parent};
      useAssetTags.getState().setTags(id,tags);
    }
    setAssets(list=>[asset,...list.filter(a=>a.id!==asset.id)]);
    if(slot)pickReference(slot,asset);
    else{
      if(kind==='version')selectAsset(asset.id);
      else openExtraAsset(asset.id);
      useBrowse.getState().switchTo(origin(asset)==='source'?'imports':origin(asset)==='generated'?'generations':origin(asset)==='working'?'working':'others',true);
    }
    toast(reused?'Using existing image':!backend?'Added to preview session':kind==='version'?'Version saved':origin(asset)==='working'?'Added to Working':'Saved to library',asset.title);
    return asset;
  }

  async function applyIntake(choice:Choice,all:boolean){
    const batch=all?pending:pending.slice(0,1);
    let done=0;
    try{
      for(const item of batch){await ingest(item,choice);done++;}
    }finally{setPending(q=>q.slice(done));}
  }

  async function saveWorking(asset:StudioAsset){
    try{
      const blob=await (await fetch(asset.src)).blob();
      const file=new File([blob],asset.title,{type:blob.type});
      await ingest({file},{kind:'source',parent:asset.id,tags:useAssetTags.getState().byAsset[asset.id]??[]});
    }catch(e){toast('Save failed',String(e));}
  }

  function addAsReference(id: string) {
    const asset = assets.find(item => item.id === id);
    if (!asset) return;
    const existing = references.find(r => r.assetId === asset.id || r.src === asset.src);
    if (existing) {
      setReferences(current => current.map(r => r.id === existing.id ? { ...r, enabled: true } : r));
      setReferencePreviewId(existing.id);
      toast('Pinned as reference', asset.title);
      return;
    }
    if (references.length >= (SEEDREAM_MODELS[model]?.max_reference_images ?? 10)) {
      toast('Reference limit reached', 'Remove an attachment before adding another.');
      return;
    }
    const refId = 'ref-' + crypto.randomUUID();
    attachReference(refId, asset.src, asset.id);
    setReferencePreviewId(refId);
    toast('Pinned to reference', asset.title);
  }

  async function saveVaultCategory(id:string,category:string|null){
    try {
      if(backend){
        const response=await backend.patchAsset(id,category?{vault_category:category}:{clear_vault:true});
        const mapped=backendAssetToStudio(response.asset,backend);
        setAssets(current=>current.map(a=>a.id===id?mapped:a));
      }else{
        setAssets(current=>current.map(a=>a.id===id?{...a,vaultCategory:category}:a));
      }
      toast(category?'Reference category saved':'Reference category cleared');
    } catch(error){toast('Reference category update failed',String(error));throw error;}
  }

  async function saveAssetTags(id:string,values:string[]){
    const clean=normalizeTags(values);
    if(backend){
      try{const response=await backend.patchAsset(id,{vault_tags:clean});useAssetTags.getState().setTags(id,response.asset.vault_tags??clean);}
      catch(error){toast('Tag update failed',String(error));throw error;}
    }else useAssetTags.getState().setTags(id,clean);
  }

  const openPatchStudio = usePatchStudio((s) => s.openForAsset);
  const reopenPatchStudio = usePatchStudio((s) => s.reopen);
  const patchOpen = usePatchStudio((s) => s.open);
  const hasPatchWip = usePatchStudio((s) => Boolean(s.session));

  async function savePatchVariant(file: File, sourceAssetId: string, referenceAssetId?: string) {
    const refTags = referenceAssetId ? (useAssetTags.getState().byAsset[referenceAssetId] ?? []) : [];
    const nextTags = normalizeTags(['patched', ...refTags]);

    if (backend) {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Failed to encode patched image.'));
        reader.readAsDataURL(file);
      });
      const res = await backend.importAsset(dataUrl, file.name, undefined, sourceAssetId,'version');
      const mapped = backendAssetToStudio(res.asset, backend);
      setAssets((current) => [mapped, ...current.filter(a=>a.id!==mapped.id)]);
      useBrowse.getState().switchTo(origin(mapped)==='generated'?'generations':'others',true);
      setActiveId(mapped.id);
      setTab('main');
      setBranchOriginId(null);
      await saveAssetTags(mapped.id, nextTags).catch(() => {});
      toast('Patched variant saved', mapped.title);
      return;
    }

    importGallery(file, sourceAssetId);
    toast('Patched variant saved', file.name);
  }

  function importGallery(file:File,parentId?:string,kind='version',snapshot?:string){
    if(!parentId){setPending(q=>[...q,{file}]);return;}
    const doc=snapshot?useCanvasDocuments.getState().docs[snapshot]:undefined;
    void ingest({file},{kind,parent:parentId,tags:[]}).then(saved=>{
      if(doc&&backend){
        try{saveCanvasSnapshot('working:'+saved.id,doc);}
        catch{toast('Image saved','Could not store editable strokes locally.');}
      }
    }).catch(e=>toast('Save failed',String(e)));
  }

  function reopenMarks(asset:StudioAsset){
    try{
      if(!asset.parentId||!assets.some(a=>a.id===asset.parentId))throw Error('Original unavailable');
      const doc=readCanvasSnapshot('working:'+asset.id);
      if(!doc)throw Error('No local stroke data for this file');
      const store=useCanvasDocuments.getState();
      const key='main:'+asset.parentId;
      store.commit(key,doc.edit);
      store.camera(key,doc.camera);
      selectAsset(asset.parentId);setTool('mask');closeFullLibrary();
    }catch(e){toast('Could not reopen marks',String(e));}
  }

  async function deleteAsset(id: string) {
    if(!assets.some(a=>a.id===id))return;
    const remaining = assets.filter((a) => a.id !== id);
    setAssets(remaining);
    setReferences(cur => cur.filter(r => r.assetId !== id));
    if (activeId === id && remaining[0]) setActiveId(remaining[0].id);
    if (compareId === id && remaining[0]) setCompareId(remaining[1]?.id ?? remaining[0].id);
    if (backend) {
      try {
        await backend.patchAsset(id, { curation_state: 'trash' });
        await refreshBackendAssets(false);
        toast('Moved to Garbage Bin', 'Removed from all active studio views.');
      } catch (err) {
        toast('Move to Garbage Bin failed', String(err));
        await refreshBackendAssets();
      }
      return;
    }
    setTrashAssets(list=>[...assets.filter(a=>a.id===id),...list]);
    toast('Moved to Garbage Bin');
  }

  async function generate() {
    if (generating || !prompt.trim()) return;
    const enabledRefs = references.filter(r => r.enabled && r.src);
    const branchExtra = branchOriginId && !enabledRefs.some(r => r.assetId === branchOriginId) ? 1 : 0;
    if (enabledRefs.length + branchExtra > (SEEDREAM_MODELS[model]?.max_reference_images ?? 10)) {
      toast('Reference limit exceeded', 'Mute or remove references before generating.');
      return;
    }
    recordPrompt({ prompt: prompt.trim(), model, ratio, resolution, createdAt: new Date().toISOString() });
    setGenerationModel(model);
    setGenerating(true);
    setTab('main');

    if (backend) {
      const mc = SEEDREAM_MODELS[model] ?? Object.values(SEEDREAM_MODELS)[0];
      const pxSize = mc.resolutions[resolution]?.[ratio] || mc.resolutions[mc.default_resolution]?.['1:1'] || '2048x2048';
      const activeRefs = references.filter((r) => r.enabled && r.assetId);
      const refIds = activeRefs.map((r) => r.assetId as string);
      const refRoles: Record<string, string> = {};
      for (const r of activeRefs) {
        if (r.assetId) refRoles[r.assetId] = r.role;
      }
      if (branchOriginId && !refIds.includes(branchOriginId)) {
        refIds.unshift(branchOriginId);
      }
      try {
        setLatestError(null);
        const res = await backend.generate({
          prompt: prompt.trim(),
          model_name: model,
          model_code: mc.model_code,
          px_size: pxSize,
          base_res: resolution,
          aspect_ratio: ratio,
          dry_run: dryRun,
          batch,
          ref_ids: refIds.slice(0, mc.max_reference_images),
          ref_roles: refRoles,
        });
        if (res.jobs?.length) {
          setJobs((prev) => [...res.jobs, ...prev].slice(0, 40));
        }
        toast(dryRun ? 'Dry-run job queued' : `Generation started (${batch}×)`, `${model} · ${pxSize.replace('x', '×')}`);
      } catch (err) {
        setGenerating(false);
        setLatestError(String(err));
        toast('Failed to queue generation', String(err));
      }
      return;
    }

    toast('Mock generation started', 'Simulating a result locally. No AI service is called.');
    try {
      const parent = assets.find((asset) => asset.id === (branchOriginId ?? activeId)) ?? activeAsset;
      const result = await mockStudioApi.generate({
        prompt, negativePrompt, model, ratio, resolution, seed, creativity,
        parentAssetId: parent.id,
        lineageId: parent.lineageId ?? parent.id,
      });
      setAssets((current) => [result, ...current]);
      useBrowse.getState().switchTo('generations',true);
      setActiveId(result.id);
      setTab('main');
      setTool('pan');
      setBranchOriginId(null);
      toast('New preview iteration', 'Simulated image added to your session gallery.');
    } catch {
      toast('Preview generation failed', 'Try the simulation again.');
    } finally {
      setGenerating(false);
    }
  }

  useEffect(() => {
    const handleKeys = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      const editing = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT';
      if (fullLibraryOpen || document.querySelector('dialog[open], .ark-reference-picker')) return;
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') { event.preventDefault(); void generate(); return; }
      if (event.key === 'Escape') {
        if(focusMode)setFocusMode(false);
        setHelpOpen(false);
        setAppSettingsOpen(false);
        if (multiSelectMode) clearMultiSelect();
        return;
      }
      if (editing || event.ctrlKey || event.metaKey || event.altKey) return;
      if(covered||patchOpen||appSettingsOpen||helpOpen)return;
      const rating=reviewKeys[event.key.toLowerCase()];
      if(rating && !event.repeat && currentId && assets.some(a=>a.id===currentId)){
        event.preventDefault();
        void rate(multiSelectMode?selectedIds:[currentId],rating).then(ok=>{if(ok){clearMultiSelect();toast('Review saved',rating==='draft'?'Unreviewed':rating==='final'?'Favorite':rating);}});
        return;
      }
      if (event.key.toLowerCase() === 'l') {
        event.preventDefault();
        setFocusMode(false);setMiniLibraryOpen((open) => !open);
        return;
      }
      if (event.key.toLowerCase() === 'g') {
        event.preventDefault();
        openFullLibrary();
        return;
      }
      if (/^[1-6]$/.test(event.key)) {
        const selected = visibleLineage[Number(event.key) - 1];
        if (selected) selectAsset(selected.id);
      }
      if (event.key === '?') setHelpOpen(true);
    };
    function onPaste(e:ClipboardEvent){
      if(e.defaultPrevented||patchOpen||covered||document.querySelector('dialog[open]')||
         (e.target as HTMLElement)?.closest('textarea,input,[contenteditable=true]'))return;
      const files=pastedImages(e.clipboardData);
      if(files.length){e.preventDefault();setPending(q=>[...q,...files.map(file=>({file}))]);}
    }
    window.addEventListener('paste',onPaste);
    window.addEventListener('keydown', handleKeys);
    return () => {window.removeEventListener('keydown', handleKeys);window.removeEventListener('paste',onPaste);};
  });



  return (
    <div className="ark-app" data-focus={focusMode} data-theme={theme} data-mini-library={miniLibraryOpen ? "open" : "closed"}>
      <div className="background-photo" />
      <div className="background-vignette" />
      <div className="background-grain" />
      <div className="app-content">
        <header className="topbar">
          <div className="brand-lockup">
            <div className="brand-mark"><span>A</span><span className="brand-mark-spark">✦</span></div>
            <div className="brand-type"><strong>ARK</strong><span>IMAGE STUDIO <i>V2</i></span></div>
          </div>
          <div className="ark-topbar-library-controls">
            <button type="button" className="ark-topbar-library-button" title="Open Full Library (G)" aria-label="Open Full Library" onClick={() => openFullLibrary()}>
              <Images size={16}/><span>Library</span>
            </button>
            <button type="button" className={`ark-topbar-library-button ${miniLibraryOpen ? 'active' : ''}`} title={miniLibraryOpen ? 'Close library drawer (L)' : 'Pin library drawer (L)'} aria-label={miniLibraryOpen ? 'Close library drawer' : 'Pin library drawer'} aria-pressed={miniLibraryOpen} onClick={() => {setFocusMode(false);setMiniLibraryOpen((open) => !open);}}>
              {miniLibraryOpen ? <PanelRightClose size={17}/> : <PanelRightOpen size={17}/>}

              <span>Explore</span>
            </button>
            <button type="button" className={`ark-topbar-library-button ark-layout-toggle ${layoutEditing ? 'active' : ''}`} title={layoutEditing ? 'Lock workspace layout' : 'Edit workspace layout'} aria-label={layoutEditing ? 'Lock workspace layout' : 'Edit workspace layout'} aria-pressed={layoutEditing} onClick={() => setLayoutEditing((value) => !value)}>
              {layoutEditing ? <Lock size={16}/> : <LayoutDashboard size={16}/>}<span>{layoutEditing ? 'Done' : 'Layout'}</span>
            </button>
            {layoutEditing && <button type="button" className="ark-topbar-library-button" aria-label="Reset workspace layout" title="Reset the current workspace layout" onClick={() => setLayoutReset((value) => value + 1)}><RotateCcw size={15}/></button>}
            {hasPatchWip && !patchOpen && (
              <button
                type="button"
                className="ark-topbar-library-button active"
                title="Resume your work-in-progress Patch Studio session"
                aria-label="Resume Patch Studio"
                onClick={() => reopenPatchStudio()}
              >
                <Sparkles size={15}/><span>Resume Patch</span>
              </button>
            )}
          </div>
          <div className="topbar-spacer" />
          <button className="topbar-icon" title="Prompt studio" aria-label="Toggle prompt studio" aria-pressed={controlsOpen} onClick={()=>{setFocusMode(false);setMiniLibraryOpen(false);setControlsOpen(v=>!v);}}><SlidersHorizontal size={17}/></button>
          <button className="topbar-icon" title={focusMode?'Exit focus (Esc)':'Focus on artwork'} aria-label="Toggle focus" aria-pressed={focusMode} onClick={()=>setFocusMode(v=>!v)}>{focusMode?<Minimize size={17}/>:<Maximize size={17}/>}</button>
          {backend&&<button className="topbar-icon" title="Jobs and workflow logs" aria-label="Workflow logs" onClick={()=>setLogsOpen(true)}>{latestError?<AlertTriangle size={17}/>:<Terminal size={17}/>}</button>}
          <div className="theme-selector"><Palette size={15} /><select aria-label="Color theme" value={theme} onChange={(event) => setTheme(event.target.value as StudioTheme)}><option value="slate">Slate</option><option value="nocturne">Forest (legacy)</option><option value="mineral">Mineral</option><option value="ember">Ember</option><option value="graphite">Graphite</option><option value="graphite-black">Graphite Black</option></select><ChevronDown size={12} /></div>
          {backend && !isBrowserBridge && /stopped|not responding|error|failed/i.test(sorterLabel) && <button type="button" className="topbar-icon studio-status-alert" title={sorterLabel} aria-label={sorterLabel} onClick={() => setAppSettingsOpen(true)}><CircleHelp size={17}/></button>}
          <button type="button" className="topbar-icon" title="Studio settings & privacy filter" aria-label="Studio settings" onClick={() => setAppSettingsOpen(true)}><Settings size={17} /></button>
          <button type="button" className="topbar-icon" title="Keyboard shortcuts (?)" aria-label="Keyboard shortcuts" onClick={() => setHelpOpen(true)}><CircleHelp size={18} /></button>
        </header>

        <ArkWorkspaceGrid controlsOpen={controlsOpen} libraryOpen={false} initialSide={miniLibrarySide} editing={layoutEditing} resetToken={layoutReset}
          canvas={<Workspace previewRevision={previewRevision} dockRef={setDockHost} onSaveTags={saveAssetTags} vaultCategories={vaultCategories} onSaveVaultCategory={saveVaultCategory}
            assets={assets} activeAsset={activeAsset} compareAsset={compareAsset} referenceAsset={referenceAsset}
            generating={generating} generationModel={generationModel}
            tab={tab} tool={tool} zoom={zoom} extraId={extraId} onExtraIdChange={setExtraId} onTabChange={setTab} onToolChange={setTool}
            onZoomChange={setZoom} onSelectAsset={selectAsset}
            lineage={visibleLineage} lineageCount={lineage.length}
            onCompareAsset={compareWith} onBranchAsset={branchFrom}
            onSendToReference={addAsReference} onDeleteAsset={deleteAsset}
            onToggleKeeper={toggleKeeper} onToast={toast}
            onOpenPatchStudio={openPatchStudio}
            onImportEdited={importGallery}
            onAttachEdited={(file,parent,kind) => {
              if (references.length >= (SEEDREAM_MODELS[model]?.max_reference_images ?? 10)) { toast('Reference limit reached'); return; }
              setPending(q=>[...q,{file,slot:'ref-'+crypto.randomUUID(),parent,kind:kind??'composition'}]);
            }}
          />}
          controls={<StudioControls dockHost={dockHost} onDropAsset={addAsReference} visible={controlsOpen}
            assets={assets} references={references} onReferencePick={pickReference} prompt={prompt} negativePrompt={negativePrompt}
            model={model} ratio={ratio} resolution={resolution} seed={seed}
            creativity={creativity} generating={generating}
            isDesktopBackend={Boolean(backend)}
            dryRun={dryRun}
            batch={batch}
            latestError={latestError}
            onDismissError={() => setLatestError(null)}
            onOpenLogs={() => setLogsOpen(true)}
            apiConfig={isBrowserBridge ? undefined : {
              apiKey: String(rawConfig.api_key ?? ''),
              baseUrl: String(rawConfig.base_url ?? ''),
              proEndpointId: String(rawConfig.pro_endpoint_id ?? ''),
            }}
            onDryRunChange={setDryRun}
            onBatchChange={setBatch}
            onSaveApiConfig={isBrowserBridge ? undefined : async (cfg) => {
              if (!backend) return;
              const next = { ...rawConfig, api_key: cfg.apiKey.trim(), base_url: cfg.baseUrl.trim(), pro_endpoint_id: cfg.proEndpointId.trim(), model };
              setRawConfig(next);
              await backend.saveConfig(next);
              toast('API settings saved', 'Stored locally in ~/.ark-image-studio.');
            }}
            onTestApi={async () => {
              if (!backend) return;
              const res = await backend.dryRun();
              toast(res.success ? 'API connection OK' : 'API test failed', res.message || res.error);
            }}
            onReferencePreview={(id) => { setPreviewRevision(v=>v+1); setReferencePreviewId(id); setTab('reference'); setTool('pan'); }}
            onReferenceReorder={(from, to) => setReferences(current => { const next = [...current]; const a = next.findIndex(r => r.id === from); const b = next.findIndex(r => r.id === to); if (a < 0 || b < 0) return current; next.splice(b, 0, next.splice(a, 1)[0]); return next; })}
            onReferenceImport={importReference}
            onReferenceToggle={(id) => setReferences((current) => current.map((ref) => ref.id === id ? { ...ref, enabled: !ref.enabled } : ref))}
            onReferenceClear={(id) => setReferences(current => current.filter(r => r.id !== id))}
            onPromptChange={setPrompt} onNegativePromptChange={setNegativePrompt}
            onModelChange={(m) => {
              setModel(m);
              const mc = SEEDREAM_MODELS[m];
              if (mc && !mc.resolutions[resolution]) setResolution(mc.default_resolution);
            }}
            onRatioChange={setRatio}
            onResolutionChange={setResolution} onSeedChange={setSeed}
            onCreativityChange={setCreativity} onGenerate={() => { void generate(); }} onToast={toast}
          />}
          library={<LibraryDrawer pinned={miniLibraryOpen} setPinned={setMiniLibraryOpen}
            disabled={layoutEditing||focusMode||covered||patchOpen||fullLibraryOpen||appSettingsOpen||helpOpen}>
            <Gallery onFocusImage={focusImage} onSaveTags={saveAssetTags} vaultCategories={vaultCategories} onSaveVaultCategory={saveVaultCategory}
            assets={assets} activeId={currentId||activeId}
            selectedIds={selectedIds}
            multiSelectMode={multiSelectMode}
            onToggleSelect={toggleSelectId}
            onStartMultiSelect={startMultiSelect}
            onSelect={openExtraAsset}
            onSetMain={selectAsset}
            onInspect={(id) => openFullLibrary(id)}
            onOpenFullLibrary={() => openFullLibrary()}

            onToggleKeeper={toggleKeeper}
            onCompare={compareWith}
            onAddReference={addAsReference} onDelete={deleteAsset}
            onImport={importGallery} onToast={toast}
            onOpenPatchStudio={openPatchStudio}
          /></LibraryDrawer>}
        />
      </div>

      {!covered&&pending.length>0&&<Intake key={pending[0].slot??pending[0].file.name+pending.length}
        pending={pending} current={currentId||activeId} assets={assets} categories={vaultCategories}
        onCancel={()=>setPending([])} onApply={applyIntake}/>}
      {!covered&&fullLibraryOpen && (
        <FullLibrary onSelectUnused={selectUnused} reopenMarks={reopenMarks} rate={rate} onSaveWorking={saveWorking} onSaveTags={saveAssetTags} vaultCategories={vaultCategories} onSaveVaultCategory={saveVaultCategory}
          assets={assets}
          scratchpadAssets={scratchpadAssets}
          trashAssets={trashAssets}
          activeId={currentId||activeId}
          initialInspectId={libraryInspectId}
          selectedIds={selectedIds}
          multiSelectMode={multiSelectMode}
          onToggleSelect={toggleSelectId}
          onStartMultiSelect={startMultiSelect}
          onSpaceChange={setFullLibSpace} onClearSelection={clearMultiSelect}
          onEmptyTrash={() => { void handleEmptyTrash(); }}
          onClose={closeFullLibrary}
          onSelect={openExtraAsset}
          onSetMain={selectAsset}
          onCompare={compareWith}
          onAddReference={addAsReference}
          onToggleKeeper={toggleKeeper}
          onDelete={deleteAsset}
          onImport={importGallery}
          onOpenPatchStudio={openPatchStudio}
          onToast={toast}
        />
      )}

      {multiSelectMode && (
        <MultiSelectBar
          count={selectedIds.length}
          onRate={value=>{void rate(selectedIds,value).then(ok=>{if(ok)clearMultiSelect();});}}
          inBinOrScratchpad={Boolean(fullLibraryOpen && (fullLibSpace === 'trash' || fullLibSpace === 'scratchpad'))}
          vaultCategories={vaultCategories}
          onAddToVault={(category) => { void assignSelectedToVault(category); }}
          onMoveToBin={() => { void moveSelectedTo('trash'); }}
          onMoveToScratchpad={() => { void moveSelectedTo('scratchpad'); }}
          onRestore={() => { void moveSelectedTo('restore'); }}
          onClear={clearMultiSelect}
        />
      )}

      <AnimatePresence>
        {notice && (
          <motion.div className="studio-toast" role="status" key={notice.id} initial={{ opacity: 0, y: 18, scale: .97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 12, scale: .97 }} transition={{ duration: .22 }}>
            <div className="toast-icon"><Check size={17} /></div>
            <div><strong>{notice.message}</strong>{notice.detail && <span>{notice.detail}</span>}</div>
            <button type="button" aria-label="Dismiss notification" onClick={() => setNotice(null)}><X size={15} /></button>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {helpOpen && (
          <motion.div className="modal-scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={() => setHelpOpen(false)}>
            <motion.div className="help-modal" role="dialog" aria-modal="true" aria-labelledby="help-title" initial={{ opacity: 0, y: 14, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 14, scale: .98 }} onMouseDown={(event) => event.stopPropagation()}>
              <div className="help-modal-head"><div><span className="section-kicker">WORKSPACE REFERENCE</span><h2 id="help-title">Keyboard & controls</h2></div><button type="button" aria-label="Close help" onClick={() => setHelpOpen(false)}><X size={18} /></button></div>
              <div className="help-shortcuts">
                <div><span>Generate image</span><kbd>Ctrl / ⌘ + Enter</kbd></div>
                <div><span>Select visible iteration</span><kbd>1 — 6</kbd></div>
                <div><span>Compare iteration with main</span><kbd>Shift + click</kbd></div>
                <div><span>Review · Unreviewed / Maybe / Keeper / Favorite / Reject</span><kbd>U M K F X</kbd></div>
                <div><span>Lineage / multi-select menu</span><kbd>Right-click</kbd></div>
                <div><span>Toggle library drawer</span><kbd>L</kbd></div>
                <div><span>Search library</span><kbd>Ctrl K</kbd></div>
                <div><span>Focus on artwork</span><kbd>Double-click thumbnail</kbd></div>
                <div><span>Open Full Library</span><kbd>G</kbd></div>
                <div><span>Privacy Cover</span><kbd>Ctrl + Shift + L</kbd></div>
                <div><span>Close / exit multi-select</span><kbd>Esc</kbd></div>
              </div>
              <div className="help-note"><Sparkles size={17} /><span>Connected to local FastAPI + SQLite library under Downloads/Images.</span></div>
              <div className="help-footer"><Monitor size={14} /> Ark Image Studio v2</div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {appSettingsOpen && (
          <motion.div className="modal-scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={() => setAppSettingsOpen(false)}>
            <motion.div className="help-modal" role="dialog" aria-modal="true" aria-labelledby="studio-settings-title" initial={{ opacity: 0, y: 14, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 14, scale: .98 }} onMouseDown={(event) => event.stopPropagation()}>
              <div className="help-modal-head"><div><h2 id="studio-settings-title">Settings &amp; Privacy</h2></div><button type="button" aria-label="Close settings" onClick={() => setAppSettingsOpen(false)}><X size={18} /></button></div>
              <p className="studio-connection-status" role="status">{isBrowserBridge ? 'Firefox local bridge connected' : backend ? (sorterLabel || 'Local backend connected') : 'Mock preview · no AI calls'} · {assets.length} images</p>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginTop: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 12px', borderRadius: 10, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <Shield size={16} />
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 600 }}>Privacy Cover on Focus Loss</div>
                      <div style={{ fontSize: 11, opacity: 0.6 }}>Auto-hide workspace on Alt+Tab / blur (Ctrl+Shift+L always locks)</div>
                    </div>
                  </div>
                  <input type="checkbox" checked={privacyEnabled} onChange={(e) => setPrivacyEnabled(e.target.checked)} style={{ width: 16, height: 16, cursor: 'pointer' }} />
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <span style={{ fontSize: 12, opacity: 0.8 }}>Workspace layout</span>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button type="button" className="text-icon-button" onClick={() => setMiniLibraryOpen((v) => !v)} style={{ padding: '4px 10px', fontSize: 12 }}>
                      {miniLibraryOpen ? 'Close drawer' : 'Pin drawer'}
                    </button>
                    <button type="button" className="text-icon-button" onClick={() => { setAppSettingsOpen(false); setLayoutEditing(true); }} style={{ padding: '4px 10px', fontSize: 12 }}>
                      Edit layout
                    </button>
                    {backend && (
                      <button type="button" className="text-icon-button" onClick={() => { setAppSettingsOpen(false); setCovered(true); }} style={{ padding: '4px 10px', fontSize: 12 }}>
                        Cover Now
                      </button>
                    )}
                  </div>
                </div>

                {backend && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '12px', borderRadius: 10, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }}>
                    <div style={{ fontSize: 11, fontWeight: 700, opacity: 0.7, letterSpacing: '0.06em' }}>BYTEPLUS API &amp; LIBRARY</div>
                    {isBrowserBridge ? <p style={{fontSize:11}}>Provider settings are managed by your local backend. Use the Firefox extension to disconnect.</p> : <>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <input type={showTopApiKey ? 'text' : 'password'} value={topApiKey} onChange={(e) => setTopApiKey(e.target.value)} placeholder="Paste BytePlus Ark API key…" style={{ flex: 1, padding: '6px 10px', borderRadius: 7, background: 'rgba(0,0,0,0.35)', border: '1px solid rgba(255,255,255,0.1)', color: 'inherit', fontSize: 12 }} />
                      <button type="button" className="text-icon-button" onClick={() => setShowTopApiKey((v) => !v)}>{showTopApiKey ? <EyeOff size={14} /> : <Eye size={14} />}</button>
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <input value={topBaseUrl} onChange={(e) => setTopBaseUrl(e.target.value)} placeholder="Base URL (optional)" style={{ flex: 1, padding: '6px 10px', borderRadius: 7, background: 'rgba(0,0,0,0.35)', border: '1px solid rgba(255,255,255,0.1)', color: 'inherit', fontSize: 12 }} />
                      <input value={topProEp} onChange={(e) => setTopProEp(e.target.value)} placeholder="Pro Endpoint ep-..." style={{ flex: 1, padding: '6px 10px', borderRadius: 7, background: 'rgba(0,0,0,0.35)', border: '1px solid rgba(255,255,255,0.1)', color: 'inherit', fontSize: 12 }} />
                    </div>
                    </>}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }}>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button type="button" className="text-icon-button" onClick={nativeOpenFolder} style={{ padding: '5px 10px', fontSize: 12 }}><FolderOpen size={13}/> Open Folder</button>
                        <button type="button" className="text-icon-button" onClick={() => { void backend.syncAssets().then(() => refreshBackendAssets(false)).then(() => toast('Library synced')); }} style={{ padding: '5px 10px', fontSize: 12 }}><RefreshCw size={13}/> Re-sync</button>
                      </div>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button type="button" className="text-icon-button" onClick={() => { void backend.dryRun().then((r) => toast(r.success ? 'API OK' : 'API test failed', r.message || r.error)); }} style={{ padding: '5px 10px', fontSize: 12 }}><TestTube size={13}/> Test</button>
                        {!isBrowserBridge && <button type="button" className="text-icon-button" onClick={() => { const next = { ...rawConfig, api_key: topApiKey.trim(), base_url: topBaseUrl.trim(), pro_endpoint_id: topProEp.trim(), model }; setRawConfig(next); void backend.saveConfig(next).then(() => toast('Settings saved')); }} style={{ padding: '5px 10px', fontSize: 12, background: 'rgba(255,255,255,0.12)' }}><Check size={13}/> Save</button>}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      {logsOpen && (
        <div className="ark-log-modal-backdrop" onClick={() => setLogsOpen(false)}>
          <div className="ark-log-modal" role="dialog" aria-modal="true" aria-label="Workflow status and error logs" onClick={(e) => e.stopPropagation()}>
            <div className="ark-log-modal-head">
              <div>
                <span className="section-kicker">WORKFLOW DIAGNOSTICS</span>
                <h2>Jobs &amp; Error Logs</h2>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                {backend && (
                  <button
                    type="button"
                    className="ark-log-refresh-btn"
                    onClick={() => {
                      void Promise.all([backend.listJobs(), backend.listLogs()]).then(([jr, lr]) => {
                        setJobs(jr.jobs || []);
                        setWorkflowLogs(lr.logs || []);
                      });
                    }}
                  >
                    <RefreshCw size={13} /> Refresh
                  </button>
                )}
                <button type="button" className="icon-button" onClick={() => setLogsOpen(false)} aria-label="Close logs">
                  <X size={16} />
                </button>
              </div>
            </div>

            <div className="ark-log-section">
              <h3>Recent Jobs ({jobs.length})</h3>
              {jobs.length === 0 ? (
                <div className="ark-log-empty">No generation jobs recorded yet in this session.</div>
              ) : (
                <div className="ark-log-jobs">
                  {jobs.slice(0, 12).map((j) => (
                    <div key={j.id} className={`ark-log-job status-${j.status}`}>
                      <span className="ark-job-badge">{j.status.toUpperCase()}</span>
                      <span className="ark-job-meta">{j.model_name || 'Unknown'} · {j.px_size || ''}</span>
                      <span className="ark-job-msg">{j.error || j.result_asset_id || j.prompt?.slice(0, 60) || j.id}</span>
                      {(j.status === 'queued' || j.status === 'running') && backend && (
                        <button type="button" className="ark-job-cancel" onClick={() => { void backend.cancelJob(j.id); }}>Cancel</button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="ark-log-section">
              <h3>Workflow Log ({workflowLogs.length})</h3>
              {workflowLogs.length === 0 ? (
                <div className="ark-log-empty">No workflow log entries yet.</div>
              ) : (
                <div className="ark-log-entries">
                  {[...workflowLogs].reverse().map((entry) => (
                    <div key={entry.id} className={`ark-log-entry level-${entry.level}`}>
                      <span className="ark-log-ts">{new Date(entry.ts).toLocaleTimeString()}</span>
                      <span className="ark-log-lvl">{entry.level.toUpperCase()}</span>
                      <div className="ark-log-body">
                        <div>{entry.message}</div>
                        {entry.detail && <pre>{entry.detail}</pre>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      <PatchStudio assets={assets} onSaveVariant={savePatchVariant} onToast={toast} />

      {backend && covered && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Workspace covered"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 2147483647,
            background: '#080a09',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <div
            style={{
              textAlign: 'center',
              padding: '28px 32px',
              borderRadius: 16,
              background: 'rgba(18, 22, 20, 0.95)',
              border: '1px solid rgba(255,255,255,0.1)',
              maxWidth: 320,
            }}
          >
            <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 6 }}>Ark Studio Covered</div>
            <p style={{ fontSize: 12, opacity: 0.65, marginBottom: 18 }}>
              Generations and background sorter continue normally.
            </p>
            <button
              type="button"
              onClick={() => setCovered(false)}
              style={{
                padding: '8px 18px',
                borderRadius: 8,
                background: '#f5f2eb',
                color: '#0a0c0b',
                fontWeight: 600,
                fontSize: 12,
                cursor: 'pointer',
              }}
            >
              Reveal Workspace
            </button>
            <div style={{ fontSize: 10, opacity: 0.45, marginTop: 12 }}>Ctrl + Shift + L</div>
          </div>
        </div>
      )}
    </div>
  );
}
