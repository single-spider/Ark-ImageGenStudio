
import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {Stage,Layer,Group,Image as KImage,Text,Transformer,Rect} from 'react-konva';
import type Konva from 'konva';
import type {StudioAsset} from '../../types/studio';
import {useCanvasImage} from './useCanvasImage';
import {asFile,downloadFile,canvas} from './raster';
type Node={id:string;assetId:string;x:number;y:number;width:number;height:number;rotation:number;locked:boolean;hidden:boolean};
type Note={id:string;x:number;y:number;text:string};
type SavedBoard={nodes:Node[];annotations:Note[];pan:{x:number;y:number};scale:number};
const KEY='ark-canvas-board-v1';
const initial:SavedBoard={nodes:[],annotations:[],pan:{x:0,y:0},scale:1};
function readBoard():SavedBoard{
 try{const v=JSON.parse(localStorage.getItem(KEY)||'null');if(!v||!Array.isArray(v.nodes)||!Array.isArray(v.annotations))return initial;
 const nodes=v.nodes.filter((n:Node)=>typeof n.id==='string'&&typeof n.assetId==='string'&&[n.x,n.y,n.width,n.height,n.rotation].every(Number.isFinite)&&n.width>0&&n.height>0).slice(0,100);
 const annotations=v.annotations.filter((a:Note)=>typeof a.id==='string'&&typeof a.text==='string'&&Number.isFinite(a.x)&&Number.isFinite(a.y)).slice(0,100);
 return {nodes,annotations,pan:Number.isFinite(v.pan?.x)&&Number.isFinite(v.pan?.y)?v.pan:initial.pan,scale:Math.max(.1,Math.min(5,Number(v.scale)||1))};
 }catch{return initial;}
}
function BoardImage({node,asset,selected,canTransform,onSelect,onChange}:{node:Node;asset:StudioAsset;selected:boolean;canTransform:boolean;onSelect:(multi:boolean)=>void;onChange:(p:Partial<Node>)=>void}){
 const {image}=useCanvasImage(asset.src);const shape=useRef<Konva.Image>(null),transform=useRef<Konva.Transformer>(null);
 useLayoutEffect(()=>{if(selected&&canTransform&&!node.locked&&shape.current&&transform.current){transform.current.nodes([shape.current]);transform.current.getLayer()?.batchDraw();}},[selected,canTransform,node.locked,image]);
 if(node.hidden)return null;
 return <Group>
 <KImage ref={shape} image={image??undefined} x={node.x} y={node.y} width={node.width} height={node.height} rotation={node.rotation} draggable={!node.locked} onClick={e=>onSelect(e.evt.shiftKey)} onTap={()=>onSelect(false)} onDragEnd={e=>onChange({x:e.target.x(),y:e.target.y()})} onTransformEnd={()=>{const s=shape.current;if(!s)return;onChange({x:s.x(),y:s.y(),width:Math.max(20,s.width()*s.scaleX()),height:Math.max(20,s.height()*s.scaleY()),rotation:s.rotation()});s.scale({x:1,y:1});}}/>
 <Text x={node.x} y={node.y-17} text={asset.title.slice(0,40)} fontSize={12} fill="#d6dce6" listening={false}/>
 {selected&&!canTransform&&<Rect x={node.x} y={node.y} width={node.width} height={node.height} rotation={node.rotation} stroke="#b9c9df" strokeWidth={1.5} listening={false}/>}
 {selected&&canTransform&&!node.locked&&<Transformer ref={transform} flipEnabled={false} keepRatio borderStroke="#b9c9df" anchorStroke="#b9c9df" anchorFill="#313c49" anchorCornerRadius={2} anchorSize={8} boundBoxFunc={(old,next)=>Math.abs(next.width)<20||Math.abs(next.height)<20?old:next}/>}
 </Group>;
}
function loadImage(src:string){return new Promise<HTMLImageElement>((resolve,reject)=>{const im=new Image();im.crossOrigin='anonymous';im.onload=()=>resolve(im);im.onerror=()=>reject(Error('Image source does not allow export'));im.src=src;});}
function corners(n:Node){const a=n.rotation*Math.PI/180;return [[0,0],[n.width,0],[n.width,n.height],[0,n.height]].map(([x,y])=>({x:n.x+x*Math.cos(a)-y*Math.sin(a),y:n.y+x*Math.sin(a)+y*Math.cos(a)}));}
export function InfiniteBoard({assets,onToast,onAttach}:{assets:StudioAsset[];onToast:(a:string,b?:string)=>void;onAttach:(f:File)=>void}){
 const root=useRef<HTMLDivElement>(null),stage=useRef<Konva.Stage>(null);
 const [saved]=useState(readBoard);
 const [size,setSize]=useState({width:1,height:1}),[nodes,setNodes]=useState<Node[]>(saved.nodes),[selected,setSelected]=useState<string[]>([]),[assetId,setAssetId]=useState(''),[scale,setScale]=useState(saved.scale),[pan,setPan]=useState(saved.pan),[panning,setPanning]=useState(false),[annotations,setAnnotations]=useState<Note[]>(saved.annotations),[note,setNote]=useState('');
 useLayoutEffect(()=>{const el=root.current;if(!el)return;const m=()=>setSize({width:Math.max(1,el.clientWidth),height:Math.max(1,el.clientHeight)});m();const o=new ResizeObserver(m);o.observe(el);return()=>o.disconnect();},[]);
 useEffect(()=>{try{localStorage.setItem(KEY,JSON.stringify({nodes,annotations,scale,pan}));}catch{/* board remains available in memory */}},[nodes,annotations,scale,pan]);
 function select(id:string,multi=false){setSelected(s=>multi?s.includes(id)?s.filter(x=>x!==id):[...s,id]:[id]);}
 function add(id=assetId||assets[0]?.id,point?:{x:number;y:number}){const asset=assets.find(a=>a.id===id);if(!asset)return;const nodeId=crypto.randomUUID();const im=new Image();im.onload=()=>{const w=240,h=w*im.naturalHeight/im.naturalWidth;setNodes(n=>[...n,{id:nodeId,assetId:asset.id,x:point?.x??(50+n.length*35-pan.x)/scale,y:point?.y??(55+n.length*35-pan.y)/scale,width:w,height:h,rotation:0,locked:false,hidden:false}]);setSelected([nodeId]);};im.onerror=()=>onToast('Unable to add image');im.src=asset.src;}
 function change(id:string,p:Partial<Node>){setNodes(n=>n.map(a=>a.id===id?{...a,...p}:a));}
 function align(axis:'x'|'y'){setNodes(n=>{const targets=n.filter(v=>selected.includes(v.id)&&!v.locked&&!v.hidden);if(targets.length<2)return n;const pos=Math.min(...targets.map(v=>v[axis]));return n.map(v=>targets.includes(v)?{...v,[axis]:pos}:v);});}
 async function exportBoard(attach:boolean){
  try{
   const visible=nodes.filter(n=>!n.hidden);
   const missing=visible.find(n=>!assets.some(a=>a.id===n.assetId));if(missing)throw Error('A visible board image is no longer in the library');
   const points=visible.flatMap(corners);
   const measure=canvas(1,1).getContext('2d')!;measure.font='18px sans-serif';
   for(const a of annotations)points.push({x:a.x,y:a.y},{x:a.x+measure.measureText(a.text).width,y:a.y+22});
   if(!points.length){onToast('Board is empty');return;}
   const x=Math.floor(Math.min(...points.map(p=>p.x))),y=Math.floor(Math.min(...points.map(p=>p.y))),w=Math.ceil(Math.max(...points.map(p=>p.x))-x),h=Math.ceil(Math.max(...points.map(p=>p.y))-y);
   const f=Math.min(2,8192/Math.max(w,h),Math.sqrt(25000000/Math.max(1,w*h)));
   const out=canvas(w*f,h*f),ctx=out.getContext('2d')!;ctx.scale(f,f);ctx.translate(-x,-y);
   const images=await Promise.all(visible.map(n=>loadImage(assets.find(a=>a.id===n.assetId)!.src)));
   visible.forEach((n,i)=>{ctx.save();ctx.translate(n.x,n.y);ctx.rotate(n.rotation*Math.PI/180);ctx.drawImage(images[i],0,0,n.width,n.height);ctx.restore();});
   ctx.font='18px sans-serif';ctx.fillStyle='#e4e9f0';ctx.textBaseline='top';annotations.forEach(a=>ctx.fillText(a.text,a.x,a.y));
   const file=await asFile(out,'ark-composition.png');if(attach)onAttach(file);else downloadFile(file);
  }catch(e){onToast('Board export failed',String(e));}
 }
 return <div ref={root} className="ark-infinite-board" onDragOver={e=>{if(e.dataTransfer.types.includes('application/x-ark-asset-id')){e.preventDefault();e.dataTransfer.dropEffect='copy';}}} onDrop={e=>{const id=e.dataTransfer.getData('application/x-ark-asset-id');if(!id)return;e.preventDefault();const r=root.current!.getBoundingClientRect();add(id,{x:(e.clientX-r.left-pan.x)/scale,y:(e.clientY-r.top-pan.y)/scale});}}>
 <Stage ref={stage} width={size.width} height={size.height} x={pan.x} y={pan.y} scaleX={scale} scaleY={scale} draggable={panning} onDragEnd={e=>{if(e.target===stage.current)setPan({x:e.target.x(),y:e.target.y()});}} onMouseDown={e=>{if(e.target===stage.current)setSelected([]);}} onWheel={e=>{e.evt.preventDefault();const p=stage.current?.getPointerPosition();if(!p)return;const next=Math.max(.1,Math.min(5,scale*Math.exp(-e.evt.deltaY*.002)));setPan({x:p.x-(p.x-pan.x)*next/scale,y:p.y-(p.y-pan.y)*next/scale});setScale(next);}}>
 <Layer>{nodes.map(n=>{const a=assets.find(a=>a.id===n.assetId);return a?<BoardImage key={n.id} node={n} asset={a} selected={selected.includes(n.id)} canTransform={selected.length===1} onSelect={multi=>select(n.id,multi)} onChange={p=>change(n.id,p)}/>:null;})}
 {annotations.map(a=><Text key={a.id} x={a.x} y={a.y} text={a.text} fill="#e4e9f0" fontSize={18} draggable onDragEnd={e=>setAnnotations(v=>v.map(n=>n.id===a.id?{...n,x:e.target.x(),y:e.target.y()}:n))}/>)}</Layer></Stage>
 <div className="ark-v2-inspector ark-v2-board-tools"><h4>Infinite canvas</h4><small>Drag from Mini Library or select below.</small><select aria-label="Board image" value={assetId||assets[0]?.id||''} onChange={e=>setAssetId(e.target.value)}>{assets.map(a=><option key={a.id} value={a.id}>{a.title}</option>)}</select><button onClick={()=>add()}>Add image</button>
 <div className="ark-v2-actions"><button aria-pressed={panning} onClick={()=>setPanning(v=>!v)}>Pan board</button><button onClick={()=>{setPan({x:0,y:0});setScale(1);}}>Reset view</button></div>
 <input aria-label="Board annotation" value={note} onChange={e=>setNote(e.target.value)} placeholder="Annotation"/><button disabled={!note.trim()} onClick={()=>{setAnnotations(a=>[...a,{id:crypto.randomUUID(),x:(60-pan.x)/scale,y:(40+a.length*25-pan.y)/scale,text:note}]);setNote('');}}>Add annotation</button>
 <div className="ark-v2-board-layers">{[...nodes].reverse().map(n=><div key={n.id} data-board-layer={n.id}><button aria-pressed={selected.includes(n.id)} onClick={e=>select(n.id,e.shiftKey)} title="Shift-click to add to selection">{assets.find(a=>a.id===n.assetId)?.title??'Unavailable image'}</button><button title="Toggle layer visibility" onClick={()=>change(n.id,{hidden:!n.hidden})}>{n.hidden?'Show':'Hide'}</button><button title="Toggle layer lock" onClick={()=>change(n.id,{locked:!n.locked})}>{n.locked?'Unlock':'Lock'}</button></div>)}
 {annotations.map(a=><div key={a.id}><span>{a.text}</span><button aria-label={'Remove annotation '+a.text} onClick={()=>setAnnotations(v=>v.filter(n=>n.id!==a.id))}>×</button></div>)}</div>
 <div className="ark-v2-actions"><button disabled={selected.length<2} onClick={()=>align('x')}>Align left</button><button disabled={selected.length<2} onClick={()=>align('y')}>Align top</button></div>
 <div className="ark-v2-actions"><button disabled={!selected.length} onClick={()=>setNodes(n=>[...n.filter(v=>!selected.includes(v.id)),...n.filter(v=>selected.includes(v.id))])}>To front</button><button disabled={!selected.length} onClick={()=>setNodes(n=>[...n.filter(v=>selected.includes(v.id)),...n.filter(v=>!selected.includes(v.id))])}>To back</button><button disabled={!selected.length} onClick={()=>{setNodes(n=>n.filter(v=>!selected.includes(v.id)||v.locked));setSelected([]);}}>Remove</button></div>
 <button onClick={()=>void exportBoard(false)}>Export composition</button><button onClick={()=>void exportBoard(true)}>Attach composition as reference</button><small>Board saved locally · Shift-click to multi-select</small></div></div>;
}
