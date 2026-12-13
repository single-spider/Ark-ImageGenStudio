import {AssetActionMenu,type AssetMenuTarget} from './library/AssetActionMenu';
import {readClipboardImage} from '../lib/clipboard-images';
import {useCallback,useEffect,useRef,useState} from 'react';
import {motion} from 'motion/react';
import {Info,Bookmark,Brush,Crop,Expand,GitCompareArrows,Hand,Layers,Layers3,Maximize2,Minus,Plus,ScanSearch,SlidersHorizontal,LayoutGrid} from 'lucide-react';
import type {StudioAsset,WorkspaceTab,WorkspaceTool} from '../types/studio';
import {ArkCanvasToolbar,CanvasToolbarDivider,CanvasToolbarGroup} from './primitives/ArkCanvasToolbar';
import {IterationDeck} from './IterationDeck';
import {GenerationMatrix} from './GenerationMatrix';
import {CanvasSurface,type CanvasCommands} from './canvas/CanvasSurface';
import {InfiniteBoard} from './canvas/InfiniteBoard';
interface WorkspaceProps {
  previewRevision:number;
  dockRef:(node:HTMLDivElement|null)=>void;
  assets: StudioAsset[];
  lineage: StudioAsset[];
  lineageCount: number;
  activeAsset: StudioAsset;
  generating: boolean;
  generationModel: string;
  compareAsset: StudioAsset;
  referenceAsset: StudioAsset | null;
  tab: WorkspaceTab;
  tool: WorkspaceTool;
  zoom: number;
  extraId?: string;
  onExtraIdChange?: (id: string) => void;
  onTabChange: (tab: WorkspaceTab) => void;
  onToolChange: (tool: WorkspaceTool) => void;
  onZoomChange: (zoom: number) => void;
  onSelectAsset: (id: string) => void;
  onCompareAsset: (id: string) => void;
  onBranchAsset: (id: string) => void;
  onSendToReference: (id: string) => void;
  onDeleteAsset: (id: string) => void;
  onToggleKeeper: (id: string) => void;
  onImportEdited: (file:File,parentId?:string,kind?:string,snapshot?:string)=>void;
  onAttachEdited: (file:File,parent?:string,kind?:string)=>void;
  onSaveTags: (id:string,tags:string[])=>Promise<void>;
  vaultCategories?: Array<{ id: string; name: string; color: string }>;
  onSaveVaultCategory?: (id: string, category: string | null) => Promise<void>;
  onOpenPatchStudio?: (id: string) => void;
  onToast: (message: string, detail?: string) => void;
}


const tabs:Array<{id:WorkspaceTab;label:string}>=[{id:'main',label:'Main image'},{id:'reference',label:'Reference image'},{id:'extra',label:'Extra image'}];
const tools=[{id:'pan',label:'Pan image',Icon:Hand},{id:'inspect',label:'Detail lens',Icon:ScanSearch},{id:'compare',label:'Compare images',Icon:GitCompareArrows},{id:'mask',label:'Paint mask',Icon:Brush},{id:'crop',label:'Crop and transform',Icon:Crop},{id:'adjust',label:'Image adjustments',Icon:SlidersHorizontal}] as const;
export function Workspace({previewRevision,dockRef,assets,lineage,lineageCount,activeAsset,compareAsset,referenceAsset,generating,generationModel,tab,tool,zoom,extraId:controlledExtraId,onExtraIdChange,onTabChange,onToolChange,onZoomChange,onSelectAsset,onCompareAsset,onBranchAsset,onSendToReference,onDeleteAsset,onToggleKeeper,onToast,onImportEdited,onAttachEdited,onSaveTags,vaultCategories,onSaveVaultCategory,onOpenPatchStudio}:WorkspaceProps){
 const stageRef=useRef<HTMLDivElement>(null),commands=useRef<CanvasCommands|null>(null);
 const [localExtraId,setLocalExtraId]=useState(''),[boardOpen,setBoardOpen]=useState(false),[iterationsOpen,setIterationsOpen]=useState(false);
 useEffect(()=>{setBoardOpen(false);setIterationsOpen(false);},[previewRevision]);
 const extraId=controlledExtraId??localExtraId;
 const setExtraId=onExtraIdChange??setLocalExtraId;
 const drawerToggleRef=useRef<HTMLButtonElement>(null);
 const [context,setContext]=useState<AssetMenuTarget|null>(null);
 const dismissContext=useCallback(()=>setContext(null),[]);
 const extraAsset=assets.find(a=>a.id===extraId)??null;
 const source=tab==='main'?activeAsset:tab==='reference'?referenceAsset??activeAsset:extraAsset??activeAsset;
 const loading=generating&&tab==='main',emptyReference=tab==='reference'&&!referenceAsset,emptyExtra=tab==='extra'&&!extraAsset,sourceInLibrary=assets.some(a=>a.id===source.id);
 useEffect(()=>{if(loading)setIterationsOpen(false);setContext(null);},[loading,source.id,tab,boardOpen]);
 return <section className="workspace-panel" aria-label="Image workspace">
 <div className="workspace-tabs" role="tablist" aria-label="Image source">{tabs.map(item=><button type="button" key={item.id} role="tab" aria-selected={!boardOpen&&tab===item.id} className={`workspace-tab ${!boardOpen&&tab===item.id?'active':''}`} onClick={()=>{setBoardOpen(false);onTabChange(item.id);if(tool==='compare'&&item.id!=='main')onToolChange('pan');}}>{!boardOpen&&tab===item.id&&<motion.span layoutId="workspace-tab-glow" className="tab-active-glow" transition={{type:'spring',stiffness:360,damping:34}}/>}<span>{item.label}</span></button>)}<button type="button" role="tab" aria-selected={boardOpen} className={`workspace-tab ${boardOpen?'active':''}`} onClick={()=>setBoardOpen(true)}><LayoutGrid size={14}/><span>Board</span></button>{tab==='extra'&&!boardOpen&&<select aria-label="Extra image asset" value={extraId} onChange={e=>setExtraId(e.target.value)}><option value="">Select image…</option>{assets.map(a=><option value={a.id} key={a.id}>{a.title}</option>)}</select>}</div>
 <div className="image-shell"><div ref={stageRef} className={`image-stage mode-${tool} ark-v2-stage`} aria-label="Interactive image canvas" onContextMenu={event=>{if(boardOpen||loading||emptyReference||emptyExtra||!sourceInLibrary||(event.target as HTMLElement).closest('.ark-v2-inspector'))return;event.preventDefault();setContext({id:source.id,x:event.clientX,y:event.clientY});}}>
 <div className="ark-board-host" hidden={!boardOpen}><InfiniteBoard assets={assets} onToast={onToast} onAttach={onAttachEdited}/></div>
 {boardOpen?null:loading?<GenerationMatrix model={generationModel}/>:emptyReference?<div className="canvas-reference-empty">Choose an image in References or right-click any image → Pin to reference.</div>:emptyExtra?<div className="canvas-reference-empty">Click any image in the library to open it in Extra image.</div>:<><div className="stage-ambient" style={{backgroundImage:`url("${source.src}")`}}/><CanvasSurface asset={source} compare={compareAsset} docId={tab+':'+source.id} tool={tool} onTool={onToolChange} onZoom={onZoomChange} onToast={onToast} onImport={onImportEdited} onAttach={onAttachEdited} commands={commands}/></>}
 </div>
 <div className="reference-host" hidden={boardOpen||iterationsOpen} ref={dockRef}/>
         {iterationsOpen && !loading && (
          <div className="canvas-iteration-drawer" id="canvas-iteration-drawer" role="region" aria-label="Iteration drawer"
            onKeyDown={(event) => {
              if (event.key === 'Escape' && !event.defaultPrevented) {
                event.stopPropagation();
                setIterationsOpen(false);
                drawerToggleRef.current?.focus();
              }
            }}>
            <IterationDeck
              assets={lineage}
              totalCount={lineageCount}
              activeId={activeAsset.id}
              onPreview={id=>{setExtraId(id);onTabChange('extra');onToolChange('pan');}}
              onSelect={onSelectAsset}
              onCompare={onCompareAsset}
              onBranch={onBranchAsset}
              onSendToReference={onSendToReference}
              onToggleKeeper={onToggleKeeper}
              onDelete={onDeleteAsset}
            />
          </div>
        )}


 {!boardOpen&&<div className="ark-canvas-overlay-tools"><ArkCanvasToolbar label="Canvas navigation and tools">
 <button type="button" className="canvas-fit-button" title="Fit image" aria-label="Fit image" disabled={loading||emptyReference} onClick={()=>commands.current?.fit()}><Maximize2 size={17}/><span>Fit</span></button>
 <button type="button" className="canvas-zoom-readout" title="View and export options" aria-label="View and export options" onClick={()=>commands.current?.viewOptions()}>{Math.round(zoom)}%</button>
 <CanvasToolbarGroup><button type="button" title="Zoom out" aria-label="Zoom out" onClick={()=>commands.current?.zoom(.8)} disabled={loading||emptyReference}><Minus size={17}/></button><button type="button" title="Zoom in" aria-label="Zoom in" onClick={()=>commands.current?.zoom(1.25)} disabled={loading||emptyReference}><Plus size={17}/></button></CanvasToolbarGroup><CanvasToolbarDivider/>
 {tools.map(({id,label,Icon})=><button type="button" key={id} title={label} aria-label={label} aria-pressed={tool===id} disabled={loading||emptyReference||(id==='compare'&&tab!=='main')} onClick={()=>onToolChange(id)}><Icon size={18} strokeWidth={1.7}/></button>)}
 <CanvasToolbarDivider/>{onOpenPatchStudio&&<button type="button" title="Open in Patch Studio" aria-label="Open in Patch Studio" disabled={loading||emptyReference||!sourceInLibrary} onClick={()=>onOpenPatchStudio(source.id)}><Layers size={17}/></button>}<button type="button" title={source.keeper?'Remove from Keepers':'Mark as Keeper'} aria-label={source.keeper?'Remove from Keepers':'Mark as Keeper'} aria-pressed={source.keeper} disabled={loading||emptyReference||!sourceInLibrary} onClick={()=>onToggleKeeper(source.id)}><Bookmark size={17} fill={source.keeper?'currentColor':'none'}/></button><button type="button" title="Image information" aria-label="Image information" disabled={loading||emptyReference} onClick={()=>onToast(source.title,[source.model,source.ratio,source.exactPixels?.replace('x','×')].filter(Boolean).join(' · '))}><Info size={17}/></button>
           <button ref={drawerToggleRef} type="button" className="canvas-iterations-button" disabled={loading} aria-expanded={iterationsOpen && !loading} aria-controls={iterationsOpen ? 'canvas-iteration-drawer' : undefined} title={iterationsOpen ? 'Collapse iterations' : 'Show iterations'} onClick={(event) => {
            if (!iterationsOpen && event.detail === 0) {
              requestAnimationFrame(() => document.querySelector<HTMLButtonElement>('#canvas-iteration-drawer .iteration-thumb')?.focus());
            }
            setIterationsOpen((open) => !open);
          }}>
            <Layers3 size={17}/><span>{lineageCount}</span>
          </button>


 <button type="button" title="Fullscreen" aria-label="Fullscreen" onClick={()=>{if(document.fullscreenElement)void document.exitFullscreen();else void stageRef.current?.parentElement?.requestFullscreen?.();}}><Expand size={17}/></button>
 </ArkCanvasToolbar></div>}
 {context&&sourceInLibrary&&<AssetActionMenu asset={source} position={context} onDismiss={dismissContext} onOpen={(id)=>{setExtraId(id);onTabChange('extra');onToolChange('pan');}} onSetMain={onSelectAsset} onInspect={()=>onToast(source.title,[source.model,source.ratio,source.exactPixels].filter(Boolean).join(' · '))} onCompare={onCompareAsset} onAddReference={onSendToReference} onToggleKeeper={onToggleKeeper} onDelete={onDeleteAsset} onToast={onToast} onSaveTags={onSaveTags} vaultCategories={vaultCategories} onSaveVaultCategory={onSaveVaultCategory} onOpenPatchStudio={onOpenPatchStudio}
  canvasActions={{copy:()=>commands.current?.copy(),save:()=>commands.current?.save(),extra:()=>{setExtraId(source.id);onTabChange('extra');onToolChange('pan');},paste:()=>{void readClipboardImage().then(f=>f?onImportEdited(f):onToast('Clipboard contains no image')).catch(()=>onToast('Clipboard unavailable','Focus the canvas and use Ctrl+V or import a file.'));}}}/>}
 </div></section>;
}
