import {useLayoutEffect} from 'react';

/** Keep the global floating dock clear of the primary generation action.
 * Preserve its normal screen-centered placement whenever there is room.
 */
export function useDockClearance(visible:boolean,controlsOpen:boolean,libraryOpen:boolean){
 useLayoutEffect(()=>{
  if(!visible)return;
  const app=document.querySelector<HTMLElement>('.ark-app');
  const dock=app?.querySelector<HTMLElement>('.ark-global-dock');
  const grid=app?.querySelector<HTMLElement>('.ark-workspace-grid');
  if(!app||!dock||!grid)return;
  let frame=0;
  const update=()=>{
   const width=window.innerWidth;
   const button=grid.querySelector<HTMLElement>('.generate-button');
   const bounds=button?.getBoundingClientRect();
   const d=dock.getBoundingClientRect();
   // Allow extra clearance for dock-item magnification and the surrounding shadow.
   const half=(dock.querySelectorAll('.dock-item').length*68+24)/2;
   const preferred=width/2;
   let center=preferred;
   let lift=12;
   if(bounds&&button?.getClientRects().length&&bounds.width>0&&bounds.bottom>window.innerHeight-12-d.height-16&&bounds.top<window.innerHeight-12+16){
    const gap=half+12;
    if(preferred+gap>bounds.left&&preferred-gap<bounds.right){
     const candidates=[bounds.left-gap,bounds.right+gap].filter(x=>x>=half+8&&x<=width-half-8);
     if(candidates.length)center=candidates.sort((a,b)=>Math.abs(a-preferred)-Math.abs(b-preferred))[0];
     else lift=Math.max(12,window.innerHeight-bounds.top+20);
    }
   }
   const left=center.toFixed(1)+'px',bottom=lift+'px';
   if(app.style.getPropertyValue('--ark-dock-center')!==left)app.style.setProperty('--ark-dock-center',left);
   if(app.style.getPropertyValue('--ark-dock-bottom')!==bottom)app.style.setProperty('--ark-dock-bottom',bottom);
  };
  const schedule=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(update);};
  const resize=new ResizeObserver(schedule);
  resize.observe(grid);grid.querySelectorAll('[data-panel],.generate-button').forEach(el=>resize.observe(el));
  const mutation=new MutationObserver(schedule);
  mutation.observe(grid,{subtree:true,attributes:true,attributeFilter:['gs-x','gs-y','gs-w','gs-h','hidden']});
  window.addEventListener('resize',schedule);schedule();
  return()=>{cancelAnimationFrame(frame);resize.disconnect();mutation.disconnect();window.removeEventListener('resize',schedule);app.style.removeProperty('--ark-dock-center');app.style.removeProperty('--ark-dock-bottom');};
 },[visible,controlsOpen,libraryOpen]);
}
