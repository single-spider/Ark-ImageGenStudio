import { create } from 'zustand';

export type Point = { x: number; y: number };
export type Rect = Point & { width: number; height: number };
export type Stroke = { points: Point[]; size: number; hardness: number; opacity: number; erase: boolean; shape: 'brush' | 'rect' | 'ellipse' | 'lasso' };
export type Adjustments = { exposure: number; contrast: number; saturation: number; temperature: number; tint: number; highlights: number; shadows: number };
export const neutral: Adjustments = { exposure: 0, contrast: 0, saturation: 0, temperature: 0, tint: 0, highlights: 0, shadows: 0 };
export type Edit = { crop: Rect | null; rotation: number; flipX: boolean; flipY: boolean; adjustments: Adjustments; strokes: Stroke[]; feather: number; invert: boolean; importedMask?: string };
export type Camera = { mode: 'fit' | 'fill' | 'manual'; scale: number; x: number; y: number };
type Document = { edit: Edit; past: Edit[]; future: Edit[]; camera: Camera };
export const freshEdit = (): Edit => ({ crop:null,rotation:0,flipX:false,flipY:false,adjustments:{...neutral},strokes:[],feather:0,invert:false });
export const freshCamera = (): Camera => ({mode:'fit',scale:1,x:0,y:0});
const empty: Document = {edit:freshEdit(),past:[],future:[],camera:freshCamera()};
interface Store {
 docs: Record<string,Document>;
 commit: (id:string, edit:Edit)=>void;
 camera: (id:string, camera:Camera)=>void;
 undo:(id:string)=>void;
 redo:(id:string)=>void;
 restore:(id:string,doc:Document)=>void;
}
export const useCanvasDocuments = create<Store>(set=>({
 docs:{},
 restore:(id,doc)=>set(s=>({docs:{...s.docs,[id]:doc}})),
 commit:(id,edit)=>set(s=>{const d=s.docs[id]??empty;return {docs:{...s.docs,[id]:{...d,edit,past:[...d.past,d.edit].slice(-40),future:[]}}};}),
 camera:(id,camera)=>set(s=>({docs:{...s.docs,[id]:{...(s.docs[id]??empty),camera}}})),
 undo:id=>set(s=>{const d=s.docs[id]??empty;if(!d.past.length)return s;return {docs:{...s.docs,[id]:{...d,edit:d.past[d.past.length-1],past:d.past.slice(0,-1),future:[d.edit,...d.future]}}};}),
 redo:id=>set(s=>{const d=s.docs[id]??empty;if(!d.future.length)return s;return {docs:{...s.docs,[id]:{...d,edit:d.future[0],past:[...d.past,d.edit],future:d.future.slice(1)}}};}),
}));
export const documentFor=(id:string)=>(s:Store)=>s.docs[id]??empty;
export function fitScale(width:number,height:number,iw:number,ih:number,fill=false) {
 return Math.max(.001,(fill?Math.max:Math.min)(Math.max(1,width-24)/Math.max(1,iw),Math.max(1,height-24)/Math.max(1,ih)));
}
export function zoomAround(camera:Camera,oldScale:number,nextScale:number,anchor:Point,center:Point):Camera {
 const scale=Math.min(16,Math.max(.02,nextScale));const f=scale/oldScale;
 return {mode:'manual',scale,x:anchor.x-center.x-(anchor.x-center.x-camera.x)*f,y:anchor.y-center.y-(anchor.y-center.y-camera.y)*f};
}
export function clampPoint(p:Point,w:number,h:number):Point {return {x:Math.min(w,Math.max(0,p.x)),y:Math.min(h,Math.max(0,p.y))};}
export function rectFrom(a:Point,b:Point):Rect{return {x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),width:Math.abs(a.x-b.x),height:Math.abs(a.y-b.y)};}

const snapshotKey=(id:string)=>'ark-canvas-snapshot-v1:'+id;
export function saveCanvasSnapshot(id:string,doc:Document){
 if(!id||id.includes('demo-import-'))throw Error('This image is temporary; use a persistent library asset.');
 localStorage.setItem(snapshotKey(id),JSON.stringify({version:1,edit:doc.edit,camera:doc.camera}));
}
function finitePoint(v:unknown):v is Point{
 if(!v||typeof v!=='object')return false;
 const p=v as Point;return Number.isFinite(p.x)&&Number.isFinite(p.y);
}
function validEdit(v:unknown):v is Edit{
 if(!v||typeof v!=='object')return false;
 const e=v as Edit;
 if(![0,90,180,270].includes(e.rotation)||typeof e.flipX!=='boolean'||typeof e.flipY!=='boolean'||typeof e.invert!=='boolean'||!Number.isFinite(e.feather)||e.feather<0||e.feather>40)return false;
 if(e.crop!==null&&(!finitePoint(e.crop)||!Number.isFinite(e.crop.width)||!Number.isFinite(e.crop.height)||e.crop.width<1||e.crop.height<1||e.crop.x<0||e.crop.y<0))return false;
 if(!e.adjustments||Object.keys(neutral).some(k=>!Number.isFinite(e.adjustments[k as keyof Adjustments])))return false;
 if(e.importedMask!==undefined&&(typeof e.importedMask!=='string'||!/^data:image\/(png|jpeg|webp);base64,/.test(e.importedMask)))return false;
 return Array.isArray(e.strokes)&&e.strokes.every(s=>s&&['brush','rect','ellipse','lasso'].includes(s.shape)&&Array.isArray(s.points)&&s.points.every(finitePoint)&&Number.isFinite(s.size)&&s.size>0&&Number.isFinite(s.hardness)&&Number.isFinite(s.opacity)&&typeof s.erase==='boolean');
}
export function readCanvasSnapshot(id:string):Document|null{
 const raw=localStorage.getItem(snapshotKey(id));if(!raw)return null;
 const d=JSON.parse(raw);
 if(d.version!==1||!validEdit(d.edit)||!finitePoint(d.camera)||!['fit','fill','manual'].includes(d.camera.mode)||!Number.isFinite(d.camera.scale)||d.camera.scale<=0)throw Error('Saved canvas state is invalid.');
 return {edit:d.edit,camera:d.camera,past:[],future:[]};
}
