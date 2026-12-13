import {useEffect,useRef,useState} from 'react';
import {reviews,reviewKeys,status,type Review} from '../../lib/library';
import type {StudioAsset} from '../../types/studio';

export type Rate=(ids:string[],value:Review)=>Promise<boolean>;
export function ReviewButtons({rate,selected,disabled}:{rate:(r:Review)=>void;selected?:Review;disabled?:boolean}){
  return <div className="review-buttons">{Object.entries(reviewKeys).map(([key,r])=>
    <button key={r} type="button" disabled={disabled} aria-pressed={selected===r} data-rating={r}
      onClick={()=>rate(r)}>{reviews[r]} <kbd>{key.toUpperCase()}</kbd></button>)}</div>;
}
export function ReviewSession({items,start,rate,close}:{items:StudioAsset[];start:string;rate:Rate;close:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [index,setIndex]=useState(Math.max(0,items.findIndex(a=>a.id===start)));
  const [history,setHistory]=useState<{index:number;before:Review}[]>([]);
  const [changes,setChanges]=useState<Record<string,Review>>({});
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState(false);
  useEffect(()=>{const el=dialog.current!;el.showModal();return ()=>el.close();},[]);
  const current=items[index];
  const move=(delta:number)=>setIndex(Math.max(0,Math.min(items.length-1,index+delta)));
  async function mark(value:Review,undo=false){
    if(busy)return;
    const pos=undo?history.at(-1)?.index:index;
    if(pos===undefined||!items[pos])return;
    const asset=items[pos];
    setBusy(true);
    const ok=await rate([asset.id],value);
    setError(!ok);
    if(ok){
      setChanges(s=>({...s,[asset.id]:value}));
      setHistory(h=>undo?h.slice(0,-1):[...h,{index:pos,before:changes[asset.id]??status(asset)}]);
      setIndex(undo?pos:index+1);
    }
    setBusy(false);
  }
  function undo(){const last=history.at(-1);if(last)void mark(last.before,true);}
  return <dialog ref={dialog} className="ark-review" onCancel={e=>{e.preventDefault();if(!busy)close();}}
    onKeyDown={e=>{
      const k=e.key.toLowerCase();
      if(busy||e.repeat)return;
      if((e.ctrlKey||e.metaKey)&&k==='z')undo();
      else if(e.altKey||e.ctrlKey||e.metaKey)return;
      else if(k==='arrowright'||k===' ')move(1);
      else if(k==='arrowleft')move(-1);
      else if(reviewKeys[k])void mark(reviewKeys[k]);
      else return;
      e.preventDefault();
    }}>
    <header>{error&&<strong role="alert">Could not save. Try again.</strong>}<span>{Math.min(index+1,items.length)} / {items.length} · {current?.title??'End of review'}</span>
      <button disabled={!history.length||busy} onClick={undo}>Undo · Ctrl Z</button>
      <button disabled={busy} onClick={close}>Done · Esc</button></header>
    <section><button disabled={!index||busy} onClick={()=>move(-1)}>←</button>
      {current?<img src={current.src} alt={current.title}/>:<h2>Review complete</h2>}
      <button disabled={busy||index>=items.length-1} onClick={()=>move(1)}>→</button></section>
    {current&&<ReviewButtons disabled={busy} selected={changes[current.id]??status(current)} rate={v=>void mark(v)}/>}
  </dialog>;
}
