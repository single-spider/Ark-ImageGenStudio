import {writeClipboardPng,pastedImages} from '../../lib/clipboard-images';
import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import type {PointerEvent as ReactPointerEvent} from 'react';
import {Stage,Layer,Group,Image as KImage,Rect as KRect,Line,Circle,Ellipse,Text} from 'react-konva';
import {ArrowLeftRight,BookOpen,Brush,Crop,Download,Eraser,Eye,FlipHorizontal,FlipVertical,ImagePlus,Maximize2,Redo2,RotateCcw,RotateCw,ScanSearch,SlidersHorizontal,Undo2} from 'lucide-react';
import type {StudioAsset,WorkspaceTool} from '../../types/studio';
import {useCanvasDocuments,documentFor,fitScale,zoomAround,clampPoint,rectFrom,neutral,freshEdit,saveCanvasSnapshot,readCanvasSnapshot,type Point,type Rect,type Stroke,type Edit,type Adjustments} from './document';
import {adjusted,maskRaster,imageRaster,asFile,downloadFile,canvas} from './raster';
import {useCanvasImage} from './useCanvasImage';

interface Props {asset:StudioAsset;compare:StudioAsset;docId:string;tool:WorkspaceTool;onTool:(t:WorkspaceTool)=>void;onZoom:(n:number)=>void;onToast:(a:string,b?:string)=>void;onImport:(f:File,parentId?:string,kind?:string,snapshot?:string)=>void;onAttach:(f:File,parent?:string,kind?:string)=>void;commands: {current:CanvasCommands|null};}
export interface CanvasCommands {fit:()=>void;zoom:(factor:number)=>void;undo:()=>void;redo:()=>void;viewOptions:()=>void;copy:()=>void;save:()=>void;}
type Comparison='curtain'|'split'|'blink'|'difference';
type Gesture={kind:'pan';start:Point;x:number;y:number}|{kind:'mask';stroke:Stroke}|{kind:'crop';start:Point}|{kind:'compare'};
const isTextInput=(target:EventTarget|null)=>target instanceof HTMLElement&&(target.isContentEditable||['INPUT','TEXTAREA','SELECT'].includes(target.tagName));
export function CanvasSurface({asset,compare,docId,tool,onTool,onZoom,onToast,onImport,onAttach,commands}:Props){
 const root=useRef<HTMLDivElement>(null);
 const [size,setSize]=useState({width:1,height:1});
 const {image,readable,error}=useCanvasImage(asset.src);
 const other=useCanvasImage(compare.src);
 const doc=useCanvasDocuments(documentFor(docId));
 const commit=useCanvasDocuments(s=>s.commit),setCamera=useCanvasDocuments(s=>s.camera),undo=useCanvasDocuments(s=>s.undo),redo=useCanvasDocuments(s=>s.redo);
 const edit=doc.edit,camera=doc.camera;
 const imported=useCanvasImage(edit.importedMask);
 const [brush,setBrush]=useState({size:48,hardness:85,opacity:100,erase:false,shape:'brush' as Stroke['shape']});
 const [overlay,setOverlay]=useState(45),[showMask,setShowMask]=useState(true),[live,setLive]=useState<Stroke|null>(null);
 const [cropDraft,setCropDraft]=useState<Rect|null>(null),[ratio,setRatio]=useState('free');
 const [hover,setHover]=useState<Point|null>(null),[lensZoom,setLensZoom]=useState(3),[lensSize,setLensSize]=useState(150),[pixel,setPixel]=useState('');
 const [comparison,setComparison]=useState<Comparison>('curtain'),[split,setSplit]=useState(50),[swapped,setSwapped]=useState(false),[blink,setBlink]=useState(false);
 const [viewOptions,setViewOptions]=useState(false);
 const [navigator,setNavigator]=useState(false),[original,setOriginal]=useState(false),[draftAdjust,setDraftAdjust]=useState<Adjustments|null>(null);
 const [viewRotation,setViewRotation]=useState(0),[viewFlip,setViewFlip]=useState(false);
 const gesture=useRef<Gesture|null>(null),space=useRef(false);
 const w=image?.naturalWidth||1,h=image?.naturalHeight||1;
 const region=tool==='crop'?{x:0,y:0,width:w,height:h}:edit.crop??{x:0,y:0,width:w,height:h};
 const rotation=(edit.rotation+viewRotation)%360;
 const rotated=rotation%180!==0;
 const rw=rotated?region.height:region.width,rh=rotated?region.width:region.height;
 const scale=camera.mode==='manual'?camera.scale:fitScale(size.width,size.height,rw,rh,camera.mode==='fill');
 const cx=size.width/2+camera.x,cy=size.height/2+camera.y;
 const sx=(edit.flipX!==viewFlip?-1:1)*scale,sy=(edit.flipY?-1:1)*scale;
 const angle=rotation*Math.PI/180;
 const imageCenter={x:region.x+region.width/2,y:region.y+region.height/2};
 function toImage(p:Point){const x=p.x-cx,y=p.y-cy;return {x:(x*Math.cos(angle)+y*Math.sin(angle))/sx+imageCenter.x,y:(-x*Math.sin(angle)+y*Math.cos(angle))/sy+imageCenter.y};}
 // While the drawer is moving, scale the fitted preview without reallocating
 // Konva's backing buffers or sending zoom updates through the whole app.
 useLayoutEffect(()=>{
   const el=root.current;
   if(!el)return;
   let timer=0;
   const stage=el.querySelector<HTMLElement>('.konvajs-content');
   const commitSize=()=>{
     const width=el.clientWidth,height=el.clientHeight;
     if(width&&height&&(width!==size.width||height!==size.height))setSize({width,height});
   };
   const measure=()=>{
     const width=el.clientWidth,height=el.clientHeight;
     window.clearTimeout(timer);
     if(!stage||!image||tool!=='pan'||camera.mode!=='fit'||gesture.current||size.width<=1||size.height<=1){
       commitSize();
       return;
     }
     if(!width||!height||width===size.width&&height===size.height){
       stage.style.removeProperty('transform');
       return;
     }
     const factor=fitScale(width,height,rw,rh)/scale;
     const x=(width-size.width)/2+camera.x*(1-factor);
     const y=(height-size.height)/2+camera.y*(1-factor);
     stage.style.transform='translate3d('+x+'px,'+y+'px,0) scale('+factor+')';
     timer=window.setTimeout(commitSize,80);
   };
   commitSize();
   const observer=new ResizeObserver(measure);
   observer.observe(el);
   return ()=>{
     observer.disconnect();
     window.clearTimeout(timer);
     stage?.style.removeProperty('transform');
   };
 },[size.width,size.height,image,tool,camera.mode,camera.x,camera.y,rw,rh,scale]);

 useEffect(()=>{setCropDraft(null);setLive(null);setHover(null);setDraftAdjust(null);setViewRotation(0);setViewFlip(false);gesture.current=null;},[docId]);
 useEffect(()=>{onZoom(scale*100);},[scale,onZoom]);
 function fit(){setCamera(docId,{mode:'fit',scale:1,x:0,y:0});}
 function zoomBy(factor:number,point={x:size.width/2,y:size.height/2}){setCamera(docId,zoomAround(camera,scale,scale*factor,point,{x:size.width/2,y:size.height/2}));}
 useLayoutEffect(()=>{commands.current={fit,zoom:zoomBy,undo:()=>undo(docId),redo:()=>redo(docId),viewOptions:()=>setViewOptions(v=>!v),copy:()=>{void exportImage('clipboard');},save:()=>{void exportImage('download');}};return()=>{commands.current=null;};});
 useEffect(()=>{const el=root.current;if(!el)return;const wheel=(e:WheelEvent)=>{if((e.target as HTMLElement).closest('.ark-v2-inspector'))return;e.preventDefault();if(gesture.current)return;const r=el.getBoundingClientRect();zoomBy(Math.exp(-Math.max(-200,Math.min(200,e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?size.height:1)))*.0025),{x:e.clientX-r.left,y:e.clientY-r.top});};el.addEventListener('wheel',wheel,{passive:false});return()=>el.removeEventListener('wheel',wheel);});
 useEffect(()=>{const down=(e:KeyboardEvent)=>{if(isTextInput(e.target))return;if(e.code==='Space'&&root.current?.contains(document.activeElement)){e.preventDefault();space.current=true;}if(!root.current?.contains(document.activeElement))return;if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();if(e.shiftKey)redo(docId);else undo(docId);}else if(e.key==='0')fit();else if(e.key==='1')setCamera(docId,{mode:'manual',scale:1,x:0,y:0});else if(e.key==='Escape'){setCropDraft(null);setLive(null);gesture.current=null;onTool('pan');}};const up=(e:KeyboardEvent)=>{if(e.code==='Space')space.current=false;};window.addEventListener('keydown',down);window.addEventListener('keyup',up);return()=>{window.removeEventListener('keydown',down);window.removeEventListener('keyup',up);};});
 useEffect(()=>{if(tool!=='compare'||comparison!=='blink')return;const timer=window.setInterval(()=>setBlink(v=>!v),650);return()=>clearInterval(timer);},[tool,comparison]);
 const preview=useMemo(()=>{if(!image||!readable||original)return image;const a=draftAdjust??edit.adjustments;if(Object.keys(neutral).every(k=>a[k as keyof Adjustments]===0))return image;try{return adjusted(image,a,1600);}catch{return image;}},[image,readable,original,draftAdjust,edit.adjustments]);
 const histogram=useMemo(()=>{
  if(tool!=='adjust'||!preview||!readable)return null;
  try{const c=canvas(128,128),ctx=c.getContext('2d',{willReadFrequently:true})!;ctx.drawImage(preview,0,0,128,128);const pixels=ctx.getImageData(0,0,128,128).data;
  const bins=Array.from({length:3},()=>Array<number>(64).fill(0));for(let i=0;i<pixels.length;i+=4)if(pixels[i+3])for(let j=0;j<3;j++)bins[j][pixels[i+j]>>2]++;
  const max=Math.max(1,...bins.flat());return bins.map(b=>b.map((v,i)=>i===0?'M0 '+(44-v/max*42):'L'+(i*3)+' '+(44-v/max*42)).join(' ')+' L189 44 L0 44 Z');
  }catch{return null;}
 },[tool,preview,readable]);
 const mask=useMemo(()=>image&&showMask&&(edit.strokes.length||edit.invert||imported.image)?maskRaster(w,h,edit,true,imported.image):null,[image,w,h,edit.strokes,edit.feather,edit.invert,showMask,imported.image]);
 const diff=useMemo(()=>{if(tool!=='compare'||comparison!=='difference'||!image||!other.image||!readable||!other.readable)return null;try{const f=Math.min(1,1600/Math.max(w,h)),c=canvas(w*f,h*f),ctx=c.getContext('2d')!;ctx.drawImage(image,0,0,c.width,c.height);ctx.globalCompositeOperation='difference';const f2=Math.min(c.width/other.image.naturalWidth,c.height/other.image.naturalHeight);const dw=other.image.naturalWidth*f2,dh=other.image.naturalHeight*f2;ctx.drawImage(other.image,(c.width-dw)/2,(c.height-dh)/2,dw,dh);return c;}catch{return null;}},[tool,comparison,image,other.image,readable,other.readable,w,h]);
 function position(e:ReactPointerEvent<HTMLDivElement>){const r=root.current!.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top};}
 function down(e:ReactPointerEvent<HTMLDivElement>){if(!image||e.button!==0||(e.target as HTMLElement).closest('.ark-v2-inspector'))return;const p=position(e),local=clampPoint(toImage(p),w,h);root.current?.focus({preventScroll:true});if(tool==='pan'||space.current)gesture.current={kind:'pan',start:p,x:camera.x,y:camera.y};else if(tool==='mask'){const raw=toImage(p);if(raw.x<region.x||raw.y<region.y||raw.x>region.x+region.width||raw.y>region.y+region.height)return;const stroke={...brush,points:[local]};gesture.current={kind:'mask',stroke};setLive(stroke);}else if(tool==='crop'){const raw=toImage(p);if(raw.x<0||raw.y<0||raw.x>w||raw.y>h)return;gesture.current={kind:'crop',start:local};setCropDraft({x:local.x,y:local.y,width:0,height:0});}else if(tool==='compare'&&comparison==='curtain'){gesture.current={kind:'compare'};setSplit(Math.max(0,Math.min(100,p.x/size.width*100)));}else return;e.currentTarget.setPointerCapture(e.pointerId);}
 function move(e:ReactPointerEvent<HTMLDivElement>){if(!image||(e.target as HTMLElement).closest('.ark-v2-inspector'))return;const p=position(e),local=clampPoint(toImage(p),w,h);setHover(p);const g=gesture.current;if(!g){if(tool==='inspect'&&readable){try{const c=canvas(1,1),ctx=c.getContext('2d')!;ctx.drawImage(image,Math.min(w-1,Math.floor(local.x)),Math.min(h-1,Math.floor(local.y)),1,1,0,0,1,1);const a=ctx.getImageData(0,0,1,1).data;setPixel('#'+[a[0],a[1],a[2]].map(n=>n.toString(16).padStart(2,'0')).join('')+' · '+Math.floor(local.x)+', '+Math.floor(local.y));}catch{setPixel('Pixel reading unavailable');}}return;}
 if(g.kind==='pan')setCamera(docId,{mode:'manual',scale,x:g.x+p.x-g.start.x,y:g.y+p.y-g.start.y});
 if(g.kind==='mask'){g.stroke={...g.stroke,points:[...g.stroke.points,local]};setLive(g.stroke);}
 if(g.kind==='crop'){let b=local;if(ratio!=='free'){const [a,bn]=ratio.split(':').map(Number);const dx=local.x-g.start.x,dy=local.y-g.start.y;const height=Math.min(Math.abs(dy),Math.abs(dx)*bn/a);b={x:g.start.x+Math.sign(dx)*height*a/bn,y:g.start.y+Math.sign(dy)*height};}setCropDraft(rectFrom(g.start,b));}
 if(g.kind==='compare')setSplit(Math.max(0,Math.min(100,p.x/size.width*100)));}
 function up(e:ReactPointerEvent<HTMLDivElement>,cancel=false){const g=gesture.current;gesture.current=null;if(g?.kind==='mask'&&!cancel)commit(docId,{...edit,strokes:[...edit.strokes,g.stroke]});setLive(null);if(cancel)setCropDraft(null);if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);}
 function update(p:Partial<Edit>){commit(docId,{...edit,...p});}
 async function exportImage(action:'annotation'|'work-mask'|'work-copy'|'download'|'reference'|'import'|'clipboard'|'mask'){
  if(!image)return;
  const maskOnly=action==='mask'||action==='work-mask';
  if(!maskOnly&&!readable){onToast('Export unavailable','The image server did not permit pixel access.');return;}
  if((maskOnly||action==='annotation')&&edit.importedMask&&!imported.image){onToast('Wait for the mask to load');return;}
  try{
   const outputEdit=tool==='crop'&&cropDraft&&cropDraft.width>=1&&cropDraft.height>=1?{...edit,crop:cropDraft}:edit;
   const marks=action==='annotation'?maskRaster(w,h,edit,true,imported.image):undefined;
   const result=maskOnly?maskRaster(w,h,edit,false,imported.image):imageRaster(image,outputEdit,marks,overlay/100);
   const suffix=maskOnly?'mask':marks?'annotated':'edited';
   const file=await asFile(result,asset.title.replace(/[^a-z0-9_-]+/gi,'-')+'-'+suffix+'.png');
   if(action==='annotation'||action==='work-mask')onImport(file,asset.id,maskOnly?'mask':'annotation',docId);
   else if(action==='work-copy')onImport(file,asset.id,tool==='crop'?'crop':'temporary');
   else if(action==='reference')onAttach(file,asset.id,tool==='crop'?'crop':'temporary');
   else if(action==='import')onImport(file,asset.id);
   else if(action==='clipboard'){await writeClipboardPng(file);onToast('Image copied');}
   else downloadFile(file);
  }catch(e){onToast('Canvas export failed',String(e));}
 }

 const drawImage=(im:CanvasImageSource|null|undefined)=>{
  if(!im)return null;
  // Preserve comparison source proportions; align its center to the main image.
  const iw=im instanceof HTMLImageElement?im.naturalWidth:im instanceof HTMLCanvasElement?im.width:w;
  const ih=im instanceof HTMLImageElement?im.naturalHeight:im instanceof HTMLCanvasElement?im.height:h;
  const fit=Math.min(w/Math.max(1,iw),h/Math.max(1,ih)),dw=iw*fit,dh=ih*fit;
  return <KImage image={im as HTMLImageElement} x={(w-dw)/2} y={(h-dh)/2} width={dw} height={dh} listening={false}/>;
 };
 const scene=(im:CanvasImageSource|null|undefined,offset=0,extraScale=1)=><Group x={cx+offset} y={cy} scaleX={sx*extraScale} scaleY={sy*extraScale} rotation={rotation} offsetX={imageCenter.x} offsetY={imageCenter.y} clipX={region.x} clipY={region.y} clipWidth={region.width} clipHeight={region.height}>{drawImage(im)}</Group>;
 const range=(label:string,value:number,min:number,max:number,step:number,change:(v:number)=>void,finish?:()=>void)=><label className="ark-v2-range"><span>{label}<output>{Number(value.toFixed(2))}</output></span><input aria-label={label} type="range" min={min} max={max} step={step} value={value} onChange={e=>change(Number(e.target.value))} onPointerUp={finish} onKeyUp={finish}/></label>;
 const adjustmentKeys=Object.keys(neutral) as (keyof Adjustments)[];
 return <div ref={root} tabIndex={0} className="ark-konva-surface stage-image" data-canvas-ready={Boolean(image)} aria-label="Konva image surface" onPaste={e=>{if(isTextInput(e.target))return;const files=pastedImages(e.clipboardData);if(files.length){e.preventDefault();e.stopPropagation();files.forEach(f=>onImport(f));}}} onPointerDown={down} onPointerMove={move} onPointerUp={e=>up(e)} onPointerCancel={e=>up(e,true)} onPointerLeave={()=>setHover(null)} style={{cursor:tool==='pan'?'grab':tool==='mask'||tool==='crop'?'crosshair':tool==='inspect'?'crosshair':'default'}}>
  {image&&<div className="canvas-status">{doc.past.length||cropDraft?'Editing · original unchanged':asset.libraryCategory==='working'?'Working file':asset.id.startsWith('demo-')?'Preview':'Library original'}</div>}
  {!image?<div className="ark-v2-loading">{error?'Image could not be loaded':'Loading image…'}</div>:<Stage width={size.width} height={size.height} listening={false}>
    <Layer listening={false}>
      {tool==='compare'&&other.image?(comparison==='split'?<><Group clipX={0} clipY={0} clipWidth={size.width/2} clipHeight={size.height}>{scene(swapped?other.image:preview,-size.width/4,.5)}</Group><Group clipX={size.width/2} clipY={0} clipWidth={size.width/2} clipHeight={size.height}>{scene(swapped?preview:other.image,size.width/4,.5)}</Group><Line points={[size.width/2,0,size.width/2,size.height]} stroke="#aebacc" strokeWidth={1}/></>:comparison==='blink'?scene(blink?other.image:preview):comparison==='difference'?scene(diff??preview):<>{scene(swapped?other.image:preview)}<Group clipX={0} clipY={0} clipWidth={size.width*split/100} clipHeight={size.height}>{scene(swapped?preview:other.image)}</Group><Line points={[size.width*split/100,0,size.width*split/100,size.height]} stroke="#e5edf9" strokeWidth={1.5}/><Circle x={size.width*split/100} y={size.height/2} radius={14} fill="#303947" stroke="#dce5f2"/><Text x={size.width*split/100-8} y={size.height/2-7} text="↔" fill="white" fontSize={15}/></>):scene(preview)}
      {(tool==='mask'||tool==='crop')&&<Group x={cx} y={cy} scaleX={sx} scaleY={sy} rotation={rotation} offsetX={imageCenter.x} offsetY={imageCenter.y} clipX={0} clipY={0} clipWidth={w} clipHeight={h}>
       {tool==='mask'&&mask&&<KImage image={mask} width={w} height={h} opacity={overlay/100}/>}
       {tool==='mask'&&live&&(()=>{
        const bounds=rectFrom(live.points[0],live.points[live.points.length-1]);
        const color=live.erase?'#f3b6b6':'#78aaff',opacity=overlay*live.opacity/10000;
        if(live.shape==='rect')return <KRect {...bounds} fill={color} opacity={opacity}/>;
        if(live.shape==='ellipse')return <Ellipse x={bounds.x+bounds.width/2} y={bounds.y+bounds.height/2} radiusX={bounds.width/2} radiusY={bounds.height/2} fill={color} opacity={opacity}/>;
        if(live.shape==='lasso')return <Line points={live.points.flatMap(p=>[p.x,p.y])} closed fill={color} opacity={opacity}/>;
        return <Line points={live.points.flatMap(p=>[p.x,p.y])} stroke={color} strokeWidth={live.size} opacity={opacity} lineCap="round" lineJoin="round"/>;
       })()}
       {tool==='crop'&&cropDraft&&<><KRect {...cropDraft} fill="#8aa9ce22" stroke="#e2e9f3" strokeWidth={1/scale}/>{[1,2].map(i=><Group key={i}><Line points={[cropDraft.x+cropDraft.width*i/3,cropDraft.y,cropDraft.x+cropDraft.width*i/3,cropDraft.y+cropDraft.height]} stroke="#e5ecf4" strokeWidth={.7/scale}/><Line points={[cropDraft.x,cropDraft.y+cropDraft.height*i/3,cropDraft.x+cropDraft.width,cropDraft.y+cropDraft.height*i/3]} stroke="#e5ecf4" strokeWidth={.7/scale}/></Group>)}</>}
      </Group>}
    </Layer>
    <Layer listening={false}>
      {tool==='inspect'&&hover&&<><Group clipFunc={ctx=>{ctx.arc(hover.x,hover.y,lensSize/2,0,Math.PI*2);}}><Group x={hover.x*(1-lensZoom)} y={hover.y*(1-lensZoom)} scaleX={lensZoom} scaleY={lensZoom}>{scene(preview)}</Group></Group><Circle {...hover} radius={lensSize/2} stroke="#e3ebf7" strokeWidth={1.5}/><Line points={[hover.x-8,hover.y,hover.x+8,hover.y]} stroke="#fff"/><Line points={[hover.x,hover.y-8,hover.x,hover.y+8]} stroke="#fff"/></>}
      {tool==='mask'&&hover&&<Circle {...hover} radius={Math.max(2,brush.size*scale/2)} stroke="#e8efff" strokeWidth={1}/>}
    </Layer>
  </Stage>}
  {!readable&&image&&<span className="ark-v2-cors">View only · pixel export unavailable</span>}
  {image&&viewOptions&&<div className="ark-v2-inspector ark-v2-navigation" onPointerDown={e=>e.stopPropagation()}><button title="Fit viewport" onClick={fit}><Maximize2 size={14}/></button><button onClick={()=>setCamera(docId,{mode:'fill',scale:1,x:0,y:0})}>Fill</button><button onClick={()=>setCamera(docId,{mode:'manual',scale:1,x:0,y:0})}>1:1</button><button title="Rotate view" onClick={()=>setViewRotation(v=>(v+90)%360)}><RotateCw size={14}/></button><button title="Mirror view" onClick={()=>setViewFlip(v=>!v)}><FlipHorizontal size={14}/></button><button title="Save canvas state" aria-label="Save canvas state" onClick={()=>{try{saveCanvasSnapshot(docId,doc);onToast('Canvas state saved');}catch(e){onToast('Could not save state',String(e));}}}>Save state</button><button title="Restore canvas state" aria-label="Restore canvas state" onClick={()=>{try{const saved=readCanvasSnapshot(docId);if(!saved){onToast('No saved state');return;}if(saved.edit.crop&&(saved.edit.crop.x+saved.edit.crop.width>w||saved.edit.crop.y+saved.edit.crop.height>h)){onToast('Saved crop no longer matches image');return;}useCanvasDocuments.getState().restore(docId,saved);onToast('Canvas state restored');}catch(e){onToast('Could not restore state',String(e));}}}>Restore state</button><button title="Toggle navigator" aria-pressed={navigator} onClick={()=>setNavigator(v=>!v)}><BookOpen size={14}/></button></div>}
  {navigator&&image&&<div className="ark-v2-inspector ark-v2-navigator" onPointerDown={e=>e.stopPropagation()}><div className="ark-v2-navigator-image"><img src={asset.src} alt="Navigator"/>{(()=>{
  const a=toImage({x:0,y:0}),b=toImage({x:size.width,y:0}),c=toImage({x:0,y:size.height}),d=toImage({x:size.width,y:size.height});
  const left=Math.max(0,Math.min(a.x,b.x,c.x,d.x)),top=Math.max(0,Math.min(a.y,b.y,c.y,d.y));
  const right=Math.min(w,Math.max(a.x,b.x,c.x,d.x)),bottom=Math.min(h,Math.max(a.y,b.y,c.y,d.y));
  if(right<=left||bottom<=top)return null;
  return <span style={{left:left/w*100+'%',top:top/h*100+'%',width:(right-left)/w*100+'%',height:(bottom-top)/h*100+'%'}}/>;
 })()}</div><button onClick={fit}>Fit view</button><small>{w} × {h} · {Math.round(scale*100)}%</small></div>}
  {image&&tool!=='pan'&&tool!=='board'&&<div className="ark-v2-inspector ark-v2-tool-panel" onPointerDown={e=>e.stopPropagation()}>
   {tool==='inspect'&&<><h4><ScanSearch size={16}/> Detail lens</h4>{range('Magnification',lensZoom,2,8,.5,setLensZoom)}{range('Diameter',lensSize,80,260,10,setLensSize)}<small>{pixel||'Move over the image'}</small></>}
   {tool==='mask'&&<><h4><Brush size={16}/> Mask & annotation</h4><button disabled={!readable||!showMask||!overlay} onClick={()=>void exportImage('annotation')}>Save annotated image</button><div className="ark-v2-actions"><button aria-pressed={!brush.erase} onClick={()=>setBrush(b=>({...b,erase:false}))}><Brush size={14}/> Paint</button><button aria-pressed={brush.erase} onClick={()=>setBrush(b=>({...b,erase:true}))}><Eraser size={14}/> Erase</button></div><select aria-label="Mask shape" value={brush.shape} onChange={e=>setBrush(b=>({...b,shape:e.target.value as Stroke['shape']}))}><option value="brush">Brush</option><option value="rect">Rectangle</option><option value="ellipse">Ellipse</option><option value="lasso">Lasso</option></select>{range('Brush size',brush.size,1,400,1,v=>setBrush(b=>({...b,size:v})))}{range('Hardness',brush.hardness,0,100,1,v=>setBrush(b=>({...b,hardness:v})))}{range('Brush opacity',brush.opacity,1,100,1,v=>setBrush(b=>({...b,opacity:v})))}{range('Overlay opacity',overlay,0,100,1,setOverlay)}{range('Feather',edit.feather,0,40,1,v=>update({feather:v}))}<div className="ark-v2-actions"><button aria-pressed={showMask} onClick={()=>setShowMask(v=>!v)}><Eye size={14}/> Overlay</button><button aria-pressed={edit.invert} onClick={()=>update({invert:!edit.invert})}>Invert</button><button onClick={()=>update({strokes:[],invert:false,feather:0,importedMask:undefined})}>Clear</button></div><label className="ark-v2-mask-import">Import mask<input type="file" accept="image/png,image/jpeg,image/webp" aria-label="Import mask" onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(!file)return;const reader=new FileReader();reader.onload=()=>{const src=String(reader.result);const im=new Image();im.onload=()=>{if(im.naturalWidth!==w||im.naturalHeight!==h){onToast('Mask dimensions do not match',`Expected ${w} × ${h}`);return;}commit(docId,{...edit,importedMask:src,strokes:[],invert:false,feather:0});};im.onerror=()=>onToast('Invalid mask image');im.src=src;};reader.readAsDataURL(file);}}/></label><button disabled={!!edit.importedMask&&!imported.image} onClick={()=>void exportImage('mask')}><Download size={14}/> Export mask</button><small>Local mask · not sent to generation API</small></>}
   {tool==='crop'&&<><h4><Crop size={16}/> Transform</h4><select aria-label="Crop aspect ratio" value={ratio} onChange={e=>{setRatio(e.target.value);setCropDraft(null);}}>{['free','1:1','4:3','3:4','16:9','9:16'].map(r=><option key={r}>{r}</option>)}</select><small>Drag on image to select crop · {cropDraft?Math.round(cropDraft.width)+' × '+Math.round(cropDraft.height):'no selection'}</small><div className="ark-v2-actions"><button title="Rotate image counterclockwise" onClick={()=>update({rotation:(edit.rotation+270)%360})}><RotateCcw size={14}/></button><button title="Rotate image clockwise" onClick={()=>update({rotation:(edit.rotation+90)%360})}><RotateCw size={14}/></button><button title="Flip image horizontally" onClick={()=>update({flipX:!edit.flipX})}><FlipHorizontal size={14}/></button><button title="Flip image vertically" onClick={()=>update({flipY:!edit.flipY})}><FlipVertical size={14}/></button></div><button disabled={!cropDraft||cropDraft.width<1||cropDraft.height<1} onClick={()=>{if(cropDraft){update({crop:{x:Math.round(cropDraft.x),y:Math.round(cropDraft.y),width:Math.max(1,Math.round(cropDraft.width)),height:Math.max(1,Math.round(cropDraft.height))}});setCropDraft(null);fit();onTool('pan');}}}>Apply crop</button><button onClick={()=>{update({crop:null});setCropDraft(null);fit();}}>Reset crop</button><button disabled={!readable} onClick={()=>void exportImage('reference')}><ImagePlus size={14}/> Attach crop as reference</button></>}
   {tool==='adjust'&&<><h4><SlidersHorizontal size={16}/> Adjustments</h4>{histogram&&<svg className="ark-v2-histogram" viewBox="0 0 189 46" role="img" aria-label="RGB histogram">{histogram.map((path,i)=><path key={i} d={path} fill={['#e78288','#85c99c','#86aef1'][i]} fillOpacity=".28" stroke={['#e78288','#85c99c','#86aef1'][i]} strokeWidth=".8"/>)}</svg>}{adjustmentKeys.map(k=>range(k[0].toUpperCase()+k.slice(1),(draftAdjust??edit.adjustments)[k],k==='exposure'?-2:-100,k==='exposure'?2:100,k==='exposure'?.05:1,v=>setDraftAdjust(a=>({... (a??edit.adjustments),[k]:v})),()=>{if(draftAdjust){update({adjustments:draftAdjust});setDraftAdjust(null);}}))}<div className="ark-v2-actions"><button aria-pressed={original} onClick={()=>setOriginal(v=>!v)}>Original</button><button onClick={()=>{setDraftAdjust(null);update({adjustments:{...neutral}});}}>Reset</button></div>{!readable&&<small>Pixel access unavailable for this source.</small>}</>}
   {tool==='compare'&&<><h4><ArrowLeftRight size={16}/> Comparison</h4><select aria-label="Comparison mode" value={comparison} onChange={e=>setComparison(e.target.value as Comparison)}>{['curtain','split','blink','difference'].map(v=><option key={v}>{v}</option>)}</select>{comparison==='curtain'&&range('Reveal',split,0,100,1,setSplit)}<button onClick={()=>setSwapped(v=>!v)}><ArrowLeftRight size={14}/> Swap images</button><small>{asset.title} / {compare.title}</small>{comparison==='difference'&&!diff&&<small>Difference requires pixel access to both images.</small>}</>}
   <div className="ark-v2-actions"><button disabled={!doc.past.length} title="Undo edit" onClick={()=>undo(docId)}><Undo2 size={14}/></button><button disabled={!doc.future.length} title="Redo edit" onClick={()=>redo(docId)}><Redo2 size={14}/></button><button title="Reset edits" onClick={()=>{commit(docId,freshEdit());setCropDraft(null);}}>Reset edits</button></div>
   {tool!=='compare'&&tool!=='inspect'&&<div className="ark-v2-export"><button disabled={!readable} onClick={()=>void exportImage('download')}><Download size={14}/> Export PNG</button><button disabled={!readable} onClick={()=>void exportImage('clipboard')}>Copy image</button><button disabled={!readable} onClick={()=>void exportImage('import')}>Save version</button><button disabled={!readable} onClick={()=>void exportImage(tool==='mask'?'work-mask':'work-copy')}>{tool==='mask'?'Save working mask':'Save working copy'}</button></div>}
  </div>}
  {tool==='pan'&&viewOptions&&<div className="ark-v2-inspector ark-v2-image-actions" onPointerDown={e=>e.stopPropagation()}><button title="Undo edit" disabled={!doc.past.length} onClick={()=>undo(docId)}><Undo2 size={14}/></button><button title="Redo edit" disabled={!doc.future.length} onClick={()=>redo(docId)}><Redo2 size={14}/></button><button disabled={!readable} title="Export edited image" onClick={()=>void exportImage('download')}><Download size={14}/></button><button title="Open adjustments" onClick={()=>onTool('adjust')}><SlidersHorizontal size={14}/></button></div>}
 </div>;
}
