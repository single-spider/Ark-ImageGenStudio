import {useEffect,useRef,useState,type ReactNode,type CSSProperties} from 'react';
import {Images,Pin,PinOff,ChevronRight} from 'lucide-react';

function clamp(n:number){return Math.min(72,Math.max(43,n));}
export function LibraryDrawer({pinned,setPinned,disabled,children}:{
  pinned:boolean;setPinned:(open:boolean)=>void;disabled:boolean;children:ReactNode
}){
  const [hover,setHover]=useState(false);
  const [width,setWidth]=useState(()=>{
    try{return clamp(Number(localStorage.getItem('ark-explore-width'))||60);}catch{return 60;}
  });
  const [resizing,setResizing]=useState(false);
  const timer=useRef(0);
  const root=useRef<HTMLDivElement>(null);
  const dragging=useRef(false);
  const open=!disabled&&(pinned||hover);
  useEffect(()=>{
    const controls=root.current?.parentElement?.querySelector<HTMLElement>('[data-panel=controls]');
    if(!controls)return;
    controls.inert=open;
    return ()=>{controls.inert=false;};
  },[open]);
  const cancel=()=>window.clearTimeout(timer.current);
  const close=()=>{cancel();setHover(false);setPinned(false);};
  function leave(){
    cancel();
    if(pinned||!open||dragging.current||resizing)return;
    timer.current=window.setTimeout(()=>{
      if(root.current?.matches(':hover'))return;
      if(document.querySelector('.ark-asset-menu,.ark-reference-picker,dialog[open]')){
        leave();return;
      }
      if(root.current?.querySelector('input:focus,select:focus'))return;
      setHover(false);
    },540);
  }
  useEffect(()=>{if(disabled){cancel();setHover(false);}},[disabled]);
  useEffect(()=>{root.current?.parentElement?.style.setProperty('--explore-width',width+'%');},[width]);
  useEffect(()=>{try{localStorage.setItem('ark-explore-width',String(width));}catch{/* optional */}},[width]);
  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{
      if(disabled||e.defaultPrevented||document.querySelector('dialog[open],.ark-reference-picker,.ark-asset-menu'))return;
      if(e.key==='Escape'&&open){close();root.current?.querySelector<HTMLButtonElement>('.archive-rail')?.focus();}
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){
        e.preventDefault();cancel();setPinned(true);
        requestAnimationFrame(()=>root.current?.querySelector<HTMLInputElement>('input[type=search]')?.focus());
      }
    };
    window.addEventListener('keydown',key);
    return ()=>window.removeEventListener('keydown',key);
  });
  useEffect(()=>{if(pinned)cancel();return cancel;},[pinned]);
  return <div className="explorer" ref={root} data-open={open} data-resizing={resizing} hidden={disabled}
    style={{'--drawer-size':width+'%'} as CSSProperties}
    onPointerEnter={cancel} onPointerLeave={leave}
    onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget)&&!e.currentTarget.matches(':hover'))leave();}}
    onDragStart={()=>{dragging.current=true;cancel();}}
    onDragEnd={()=>{dragging.current=false;if(!root.current?.matches(':hover'))leave();}}>
    <button className="archive-rail" aria-expanded={open} aria-pressed={pinned} aria-label="Pin library drawer" title="Explore library · L"
      onPointerEnter={e=>{cancel();if(!open&&e.pointerType==='mouse'&&!e.buttons)timer.current=window.setTimeout(()=>setHover(true),300);}}
      onClick={()=>{if(pinned)close();else{cancel();setPinned(true);setHover(false);}}}>
      <Images size={16}/><span>Library</span>{pinned?<Pin size={13}/>:<i/>}
    </button>
    <div className="archive-sheet" inert={!open}>
      <div className="archive-grip" role="separator" aria-label="Resize library" aria-orientation="vertical" tabIndex={0}
        aria-valuenow={Math.round(width)} aria-valuemin={43} aria-valuemax={72}
        onKeyDown={e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();setWidth(clamp(width+(e.key==='ArrowLeft'?2:-2)));}}}
        onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);setResizing(true);setPinned(true);setHover(false);}}
        onPointerMove={e=>{if(!e.currentTarget.hasPointerCapture(e.pointerId))return;
          const bounds=root.current!.getBoundingClientRect();setWidth(clamp(100*(bounds.right-e.clientX)/bounds.width));}}
        onLostPointerCapture={()=>setResizing(false)}/>
      <div className="archive-window-actions">
        <button aria-pressed={pinned} title={pinned?'Unpin':'Pin open'} onClick={()=>{setHover(pinned);setPinned(!pinned);}}>{pinned?<PinOff size={16}/>:<Pin size={16}/>}</button>
        <button title="Close library (Esc)" onClick={close}><ChevronRight size={19}/></button>
      </div>
      {children}
    </div>
  </div>;
}
