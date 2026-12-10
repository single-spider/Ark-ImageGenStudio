import {useEffect,useState} from 'react';
export function useCanvasImage(src:string|undefined){
 const [state,setState]=useState<{src:string;image:HTMLImageElement|null;readable:boolean;error:boolean}>({src:'',image:null,readable:false,error:false});
 useEffect(()=>{if(!src)return;let alive=true;const im=new Image();im.crossOrigin='anonymous';
 const done=(image:HTMLImageElement,readable:boolean)=>{if(alive)setState({src,image,readable,error:false});};
 im.onload=()=>done(im,true);im.onerror=()=>{const fallback=new Image();fallback.onload=()=>done(fallback,false);fallback.onerror=()=>{if(alive)setState({src,image:null,readable:false,error:true});};fallback.src=src;};im.src=src;
 return()=>{alive=false;};},[src]);
 return state.src===src?state:{image:null,readable:false,error:false};
}
