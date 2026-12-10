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
}
export const useCanvasDocuments = create<Store>(set=>({
 docs:{},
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
