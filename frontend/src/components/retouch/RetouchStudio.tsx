import {useEffect,useRef,useState} from 'react';
import type {PointerEvent as ReactPointerEvent} from 'react';
import {X,Undo2,RotateCcw,Download,Save,Eye} from 'lucide-react';
import type {StudioAsset} from '../../types/studio';
import {useCanvasImage} from '../canvas/useCanvasImage';
import {neutral,type Adjustments,type Stroke,type Point} from '../canvas/document';
import {asFile,downloadFile} from '../canvas/raster';
import {localRetouch} from './retouch-raster';
import './RetouchStudio.css';

type Props={asset:StudioAsset;onClose:()=>void;onSave:(file:File,parentId:string)=>Promise<boolean>;onToast:(message:string,detail?:string)=>void};
const fields:Array<{key:keyof Adjustments;label:string;min:number;max:number;step:number}>=[
 {key:'exposure',label:'Exposure',min:-2,max:2,step:.1},
 {key:'contrast',label:'Contrast',min:-100,max:100,step:1},
 {key:'saturation',label:'Saturation',min:-100,max:100,step:1},
 {key:'temperature',label:'Temperature',min:-100,max:100,step:1},
 {key:'tint',label:'Tint',min:-100,max:100,step:1},
 {key:'highlights',label:'Highlights',min:-100,max:100,step:1},
 {key:'shadows',label:'Shadows',min:-100,max:100,step:1}
];
const selectionTools:Array<{id:Stroke['shape'];name:string}>=[{id:'rect',name:'Rectangle'},{id:'ellipse',name:'Ellipse'},{id:'lasso',name:'Lasso'},{id:'brush',name:'Brush'}];
export function RetouchStudio({asset,onClose,onSave,onToast}:Props){
 const dialog=useRef<HTMLDialogElement>(null),surface=useRef<HTMLCanvasElement>(null),gesture=useRef<Stroke|null>(null);
 const {image,readable,error}=useCanvasImage(asset.src);
 const [strokes,setStrokes]=useState<Stroke[]>([]),[draft,setDraft]=useState<Stroke|null>(null);
 const [tool,setTool]=useState<Stroke['shape']>('rect'),[erase,setErase]=useState(false);
 const [size,setSize]=useState(8),[feather,setFeather]=useState(0),[invert,setInvert]=useState(false);
 const [corrections,setCorrections]=useState<Adjustments>({...neutral,exposure:.4});
 const [before,setBefore]=useState(false),[overlay,setOverlay]=useState(true),[busy,setBusy]=useState(false);
 const [failure,setFailure]=useState('');
 useEffect(()=>{const d=dialog.current;if(!d)return;d.showModal();return()=>{if(d.open)d.close();};},[]);
 useEffect(()=>{
   if(!image||!surface.current)return;
   try{
     const result=localRetouch(image,corrections,draft?[...strokes,draft]:strokes,feather,invert,1000,before,overlay);
     const target=surface.current;target.width=result.width;target.height=result.height;
     target.getContext('2d')!.drawImage(result,0,0);
     setFailure('');
   }catch(err){setFailure(String(err));}
 },[image,corrections,strokes,draft,feather,invert,before,overlay]);
 function point(event:ReactPointerEvent<HTMLCanvasElement>):Point{
   const r=event.currentTarget.getBoundingClientRect();
   return {x:Math.max(0,Math.min(image!.naturalWidth,(event.clientX-r.left)/r.width*image!.naturalWidth)),y:Math.max(0,Math.min(image!.naturalHeight,(event.clientY-r.top)/r.height*image!.naturalHeight))};
 }
 function down(event:ReactPointerEvent<HTMLCanvasElement>){
   if(!image||!readable||busy||event.button!==0)return;
   event.currentTarget.setPointerCapture(event.pointerId);
   const p=point(event);
   const stroke:Stroke={shape:tool,points:[p,p],size:Math.max(1,Math.min(image.naturalWidth,image.naturalHeight)*size/100),hardness:100,opacity:100,erase};
   gesture.current=stroke;setDraft(stroke);setBefore(false);
 }
 function move(event:ReactPointerEvent<HTMLCanvasElement>){
   const current=gesture.current;if(!current||!image)return;
   const p=point(event);
   const points=current.shape==='rect'||current.shape==='ellipse'?[current.points[0],p]:[...current.points,p];
   const next={...current,points};gesture.current=next;setDraft(next);
 }
 function end(event:ReactPointerEvent<HTMLCanvasElement>,cancel=false){
   if(!gesture.current)return;
   const current=gesture.current;
   if(!cancel){const p=point(event);const points=current.shape==='rect'||current.shape==='ellipse'?[current.points[0],p]:[...current.points,p];setStrokes(s=>[...s,{...current,points}].slice(-100));}
   gesture.current=null;setDraft(null);
   if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);
 }
 function reset(){setStrokes([]);setInvert(false);setFeather(0);setCorrections({...neutral});setBefore(false);}
 const ready=!!image&&readable&&(strokes.length>0||invert)&&!busy&&!failure;
 async function exportResult(save:boolean){
   if(!ready||!image)return;
   setBusy(true);
   try{
     const output=localRetouch(image,corrections,strokes,feather,invert);
     const name=asset.title.replace(/\.[^.]+$/,'').replace(/[^a-z0-9_-]+/gi,'-')+'-retouch.png';
     const file=await asFile(output,name);
     if(save){if(await onSave(file,asset.id))onClose();}
     else{downloadFile(file);onToast('Retouched image exported');}
   }catch(err){onToast('Retouch export failed',String(err));}
   finally{setBusy(false);}
 }
 return <dialog ref={dialog} className="ark-retouch-studio" aria-label="Local Retouch Studio" onCancel={e=>{e.preventDefault();if(!busy)onClose();}} onKeyDown={e=>e.stopPropagation()}>
   <header className="ark-retouch-head"><div><small>ARK / LOCAL EDITING</small><h2>Retouch Studio</h2><span>{asset.title}{image?' · '+image.naturalWidth+' × '+image.naturalHeight:''}</span></div><button type="button" title="Close Retouch Studio" aria-label="Close Retouch Studio" disabled={busy} onClick={onClose}><X size={20}/></button></header>
   <div className="ark-retouch-body">
     <section className="ark-retouch-workspace" aria-label="Retouch workspace">
       <div className="ark-retouch-tools">{selectionTools.map(t=><button key={t.id} type="button" aria-pressed={tool===t.id} onClick={()=>setTool(t.id)}>{t.name}</button>)}<button type="button" aria-pressed={erase} onClick={()=>setErase(v=>!v)}>{erase?'Subtract':'Add'}</button><button type="button" disabled={!strokes.length} onClick={()=>setStrokes(s=>s.slice(0,-1))}><Undo2 size={15}/> Undo</button></div>
       <div className="ark-retouch-stage">{!image&&<span>{error?'Image could not be loaded.':'Loading source…'}</span>}<canvas hidden={!image} ref={surface} aria-label="Regional adjustment canvas" onPointerDown={down} onPointerMove={move} onPointerUp={e=>end(e)} onPointerCancel={e=>end(e,true)} /></div>
       <div className="ark-retouch-tools"><button type="button" aria-pressed={before} onClick={()=>setBefore(v=>!v)}><Eye size={15}/>{before?'Original':'Adjusted'}</button><button type="button" aria-pressed={overlay} onClick={()=>setOverlay(v=>!v)}>Selection overlay</button><span>{strokes.length} selection strokes</span></div>
       {image&&!readable&&<p role="alert">This source does not permit pixel access. Choose a local image.</p>}{failure&&<p role="alert">{failure}</p>}
     </section>
     <aside className="ark-retouch-inspector">
       <h3>Selection</h3>
       <label>Brush size <output>{size}%</output><input type="range" min="1" max="30" value={size} onChange={e=>setSize(+e.target.value)}/></label>
       <label>Feather <output>{feather}px</output><input type="range" min="0" max="100" value={feather} onChange={e=>setFeather(+e.target.value)}/></label>
       <label className="ark-retouch-check"><input type="checkbox" checked={invert} onChange={e=>setInvert(e.target.checked)}/> Invert selection</label>
       <h3>Local adjustments</h3>
       {fields.map(f=><label key={f.key}>{f.label}<output>{corrections[f.key]}</output><input type="range" aria-label={f.label} min={f.min} max={f.max} step={f.step} value={corrections[f.key]} onChange={e=>setCorrections(a=>({...a,[f.key]:+e.target.value}))}/></label>)}
       <button type="button" onClick={reset}><RotateCcw size={15}/> Reset all</button>
     </aside>
   </div>
   <footer className="ark-retouch-footer"><span>Local, non-destructive adjustments. The original remains unchanged.</span><button type="button" disabled={!ready} onClick={()=>void exportResult(false)}><Download size={16}/> Export PNG</button><button className="ark-retouch-primary" type="button" disabled={!ready} onClick={()=>void exportResult(true)}><Save size={16}/>{busy?'Saving…':'Save variant'}</button></footer>
 </dialog>;
}
