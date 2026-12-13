import { neutral, type Edit, type Stroke, type Adjustments } from './document';
export function canvas(w:number,h:number){const c=document.createElement('canvas');c.width=Math.max(1,Math.round(w));c.height=Math.max(1,Math.round(h));return c;}
export function adjusted(image:HTMLImageElement,a:Adjustments,max=Infinity):HTMLCanvasElement {
 const scale=Math.min(1,max/Math.max(image.naturalWidth,image.naturalHeight));
 const c=canvas(image.naturalWidth*scale,image.naturalHeight*scale),ctx=c.getContext('2d',{willReadFrequently:true})!;
 ctx.drawImage(image,0,0,c.width,c.height);
 if(Object.keys(neutral).every(k=>a[k as keyof Adjustments]===0))return c;
 const data=ctx.getImageData(0,0,c.width,c.height),p=data.data;
 const exposure=2**a.exposure, contrast=1+a.contrast/100,saturation=1+a.saturation/100;
 for(let i=0;i<p.length;i+=4){
  let r=p[i]*exposure,g=p[i+1]*exposure,b=p[i+2]*exposure;
  const l=(.2126*r+.7152*g+.0722*b)/255;
  const tone=a.highlights/100*Math.max(0,l-.5)*100+a.shadows/100*Math.max(0,.5-l)*100;
  r=(r-128)*contrast+128+tone+a.temperature*.35+a.tint*.16;
  g=(g-128)*contrast+128+tone-a.tint*.3;
  b=(b-128)*contrast+128+tone-a.temperature*.35+a.tint*.16;
  const gray=.2126*r+.7152*g+.0722*b;
  p[i]=gray+(r-gray)*saturation;p[i+1]=gray+(g-gray)*saturation;p[i+2]=gray+(b-gray)*saturation;
 }
 ctx.putImageData(data,0,0);return c;
}
function paint(ctx:CanvasRenderingContext2D,s:Stroke){
 const pts=s.points;if(!pts.length)return;
 ctx.save();ctx.globalCompositeOperation=s.erase?'destination-out':'source-over';ctx.globalAlpha=s.opacity/100;
 ctx.fillStyle='#fff';ctx.strokeStyle='#fff';ctx.lineCap='round';ctx.lineJoin='round';ctx.lineWidth=s.size;
 if(s.shape==='rect'||s.shape==='ellipse'){
  const a=pts[0],b=pts[pts.length-1],x=Math.min(a.x,b.x),y=Math.min(a.y,b.y),w=Math.abs(a.x-b.x),h=Math.abs(a.y-b.y);
  if(s.shape==='rect')ctx.fillRect(x,y,w,h);else{ctx.beginPath();ctx.ellipse(x+w/2,y+h/2,w/2,h/2,0,0,2*Math.PI);ctx.fill();}
 }else if(s.shape==='lasso'){ctx.beginPath();ctx.moveTo(pts[0].x,pts[0].y);pts.slice(1).forEach(p=>ctx.lineTo(p.x,p.y));ctx.closePath();ctx.fill();}
 else{
  const radius=s.size/2;
  const dab=(x:number,y:number)=>{
   if(s.hardness>=99){ctx.beginPath();ctx.arc(x,y,radius,0,Math.PI*2);ctx.fill();return;}
   const g=ctx.createRadialGradient(x,y,radius*s.hardness/100,x,y,radius);g.addColorStop(0,'white');g.addColorStop(1,'rgba(255,255,255,0)');ctx.fillStyle=g;ctx.fillRect(x-radius,y-radius,s.size,s.size);
  };
  dab(pts[0].x,pts[0].y);
  for(let i=1;i<pts.length;i++){const a=pts[i-1],b=pts[i],n=Math.max(1,Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)/Math.max(1,radius*.25)));for(let k=1;k<=n;k++)dab(a.x+(b.x-a.x)*k/n,a.y+(b.y-a.y)*k/n);}
 }
 ctx.restore();
}
export function maskRaster(w:number,h:number,edit:Edit,overlay=false,imported?:HTMLImageElement|null){
 const raw=canvas(w,h),ctx=raw.getContext('2d',{willReadFrequently:!!imported})!;
 if(imported){ctx.drawImage(imported,0,0,w,h);const data=ctx.getImageData(0,0,w,h);for(let i=0;i<data.data.length;i+=4){const d=data.data;d[i+3]=Math.round((.2126*d[i]+.7152*d[i+1]+.0722*d[i+2])*d[i+3]/255);d[i]=d[i+1]=d[i+2]=255;}ctx.putImageData(data,0,0);}
 // Composite each stroke once, so overlapping dabs do not multiply its opacity.
 if(edit.strokes.length){const scratch=canvas(w,h),c=scratch.getContext('2d')!;for(const s of edit.strokes){c.clearRect(0,0,w,h);paint(c,{...s,opacity:100,erase:false});ctx.save();ctx.globalAlpha=s.opacity/100;ctx.globalCompositeOperation=s.erase?'destination-out':'source-over';ctx.drawImage(scratch,0,0);ctx.restore();}scratch.width=1;scratch.height=1;}
 let mask=raw;
 if(edit.feather>0){mask=canvas(w,h);const c=mask.getContext('2d')!;c.filter='blur('+edit.feather+'px)';c.drawImage(raw,0,0);}
 const out=canvas(w,h),c=out.getContext('2d')!;
 if(edit.invert){c.fillStyle=overlay?'#78aaff':'white';c.fillRect(0,0,w,h);c.globalCompositeOperation='destination-out';c.drawImage(mask,0,0);}
 else {c.drawImage(mask,0,0);if(overlay){c.globalCompositeOperation='source-in';c.fillStyle='#78aaff';c.fillRect(0,0,w,h);}}
 if(!overlay){const opaque=canvas(w,h),o=opaque.getContext('2d')!;o.fillStyle='black';o.fillRect(0,0,w,h);o.drawImage(out,0,0);return opaque;}
 return out;
}
export function imageRaster(image:HTMLImageElement,edit:Edit,annotation?:HTMLCanvasElement,opacity=1){
 const source=adjusted(image,edit.adjustments);
 if(annotation){
   const layer=source.getContext('2d')!;
   layer.save();layer.globalAlpha=opacity;layer.drawImage(annotation,0,0);layer.restore();
 }
 const r=edit.crop??{x:0,y:0,width:source.width,height:source.height};
 const angle=edit.rotation*Math.PI/180;const c=canvas(Math.abs(r.width*Math.cos(angle))+Math.abs(r.height*Math.sin(angle)),Math.abs(r.width*Math.sin(angle))+Math.abs(r.height*Math.cos(angle)));
 const ctx=c.getContext('2d')!;ctx.translate(c.width/2,c.height/2);ctx.rotate(angle);ctx.scale(edit.flipX?-1:1,edit.flipY?-1:1);
 ctx.drawImage(source,r.x,r.y,r.width,r.height,-r.width/2,-r.height/2,r.width,r.height);return c;
}
export function asFile(c:HTMLCanvasElement,name:string):Promise<File>{return new Promise((resolve,reject)=>{try{c.toBlob(b=>b?resolve(new File([b],name,{type:'image/png'})):reject(Error('Image export failed')),'image/png');}catch(e){reject(e);}});}
export function downloadFile(file:File){const url=URL.createObjectURL(file);const a=document.createElement('a');a.href=url;a.download=file.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);}
