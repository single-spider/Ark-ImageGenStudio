import {adjusted,canvas,maskRaster} from '../canvas/raster';
import {freshEdit,type Adjustments,type Stroke} from '../canvas/document';

/** Apply tonal adjustments to selected portions of a single local source. */
export function localRetouch(source:HTMLImageElement, corrections:Adjustments, strokes:Stroke[], feather:number, invert:boolean, max=Infinity, before=false, overlay=false){
  const changed=adjusted(source,corrections,max);
  const {width:w,height:h}=changed;
  const out=canvas(w,h),ctx=out.getContext('2d')!;
  ctx.drawImage(source,0,0,w,h);
  const sx=w/source.naturalWidth,sy=h/source.naturalHeight;
  const edit={...freshEdit(),feather:feather*sx,invert,strokes:strokes.map(s=>({...s,size:s.size*sx,points:s.points.map(p=>({x:p.x*sx,y:p.y*sy}))}))};
  const mask=maskRaster(w,h,edit,true);
  if(!before){
    const c=changed.getContext('2d')!;
    c.globalCompositeOperation='destination-in';
    c.drawImage(mask,0,0);
    ctx.globalCompositeOperation='source-atop';
    ctx.drawImage(changed,0,0);
    ctx.globalCompositeOperation='source-over';
  }
  if(overlay){
    ctx.globalAlpha=.28;
    ctx.drawImage(mask,0,0);
    ctx.globalAlpha=1;
  }
  return out;
}
