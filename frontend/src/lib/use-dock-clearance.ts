import {useEffect} from 'react';

/** Keep the independent floating dock away from the generation button. */
export function useDockClearance(visible:boolean,controlsOpen:boolean,libraryOpen:boolean){
 useEffect(()=>{
  if(!visible)return;
  let frame=0;
  let observed:Element[]=[];
  const update=()=>{
   const app=document.querySelector<HTMLElement>('.ark-app');
   const dock=app?.querySelector<HTMLElement>('.ark-global-dock');
   const grid=app?.querySelector<HTMLElement>('.ark-workspace-grid');
   if(!app||!dock||!grid)return;
   const button=Array.from(grid.querySelectorAll<HTMLElement>('.generate-button')).find(el=>el.getBoundingClientRect().width>0&&el.getBoundingClientRect().height>0);
   const next=[grid,dock,...grid.querySelectorAll('[data-panel]'),...(button?[button]:[])];
   if(next.length!==observed.length||next.some((el,i)=>el!==observed[i])){
    resize.disconnect();next.forEach(el=>resize.observe(el));observed=next;
   }
   const width=window.innerWidth,height=window.innerHeight;
   const bounds=button?.getBoundingClientRect();
   const half=Math.max(dock.offsetWidth/2+24,(dock.querySelectorAll('.dock-item').length*68+24)/2);
   const preferred=width/2;
   let center=preferred,lift=12;
   if(bounds&&bounds.bottom>height-12-Math.max(58,dock.offsetHeight)-16&&bounds.top<height+4){
    const gap=half+12;
    if(preferred+gap>bounds.left&&preferred-gap<bounds.right){
     const candidates=[bounds.left-gap,bounds.right+gap].filter(x=>x>=half+8&&x<=width-half-8);
     if(candidates.length)center=candidates.sort((a,b)=>Math.abs(a-preferred)-Math.abs(b-preferred))[0];
     else lift=Math.max(12,height-bounds.top+20);
    }
   }
   // Assign actual positioning on the fixed dock; no inherited-token dependency.
   const x=center.toFixed(1)+'px',y=lift+'px';
   if(dock.style.left!==x)dock.style.left=x;
   if(dock.style.bottom!==y)dock.style.bottom=y;
  };
  const schedule=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(update);};
  const resize=new ResizeObserver(schedule);
  const mutation=new MutationObserver(schedule);
  mutation.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['gs-x','gs-y','gs-w','gs-h','hidden']});
  window.addEventListener('resize',schedule);schedule();
  return()=>{cancelAnimationFrame(frame);resize.disconnect();mutation.disconnect();window.removeEventListener('resize',schedule);};
 },[visible,controlsOpen,libraryOpen]);
}
