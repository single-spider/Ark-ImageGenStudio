import {useEffect,useRef,useState} from 'react';
import type {StudioAsset} from '../../types/studio';
import {normalizeTags} from '../../lib/asset-tags';

export interface Pending {file:File; slot?:string; parent?:string; kind?:string}
export interface Choice {kind:string; category?:string; name?:string; tags:string[]; parent?:string}
export function Intake({pending,assets,current,categories,onCancel,onApply}:{
  pending:Pending[];assets:StudioAsset[];current:string;categories:{id:string;name:string}[];
  onCancel:()=>void;onApply:(choice:Choice,all:boolean)=>Promise<void>;
}){
  const first=pending[0];
  const dialog=useRef<HTMLDialogElement>(null);
  const [url,setUrl]=useState('');
  const [choice,choose]=useState(first.kind??'temporary');
  const [parent,setParent]=useState(first.parent??current);
  const [name,setName]=useState('');
  const [tags,setTags]=useState('');
  const [all,setAll]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  useEffect(()=>{
    const el=dialog.current!,src=URL.createObjectURL(first.file);
    setUrl(src);el.showModal();
    return ()=>{el.close();URL.revokeObjectURL(src);};
  },[first]);
  const options=[...categories.map(c=>['vault:'+c.id,c.name]),['source','Source'],['others','Others'],
    ['temporary','Temporary'],['annotation','Annotation'],['mask','Mask'],['crop','Crop'],['composition','Composition']];
  const working=['temporary','annotation','mask','crop','composition'].includes(choice);
  const link=working&&choice!=='temporary';
  const category=choice.startsWith('vault:')?choice.slice(6):undefined;
  const target=assets.find(a=>a.id===parent);
  async function apply(){
    if(busy)return;
    setBusy(true);
    try{await onApply({kind:category?'source':choice,category,name:all?'':name.trim(),tags:normalizeTags(tags.split(',')),parent:link?target?.id:undefined},all);}
    catch(e){setError(String(e));setBusy(false);}
  }
  return <dialog className="ark-intake" ref={dialog} onCancel={e=>{e.preventDefault();if(!busy)onCancel();}}
    onKeyDown={e=>{if(e.target instanceof HTMLInputElement||e.target instanceof HTMLSelectElement)return;
      if(/^[1-9]$/.test(e.key)&&options[+e.key-1])choose(options[+e.key-1][0]);}}>
    <form onSubmit={e=>{e.preventDefault();void apply();}}>
      <div className="intake-head"><img src={url} alt="Import preview"/><div>
        <small>{first.slot?'ATTACH REFERENCE':'ADD IMAGE'} · {pending.length} pending</small>
        <h2>Where does this belong?</h2>
        <input disabled={all} aria-label="Optional image name" placeholder={first.file.name} value={name} onChange={e=>setName(e.target.value)}/>
      </div></div>
      <fieldset disabled={busy}>
        <legend>Permanent library</legend>
        <div className="intake-grid">{options.map(([key,label],i)=><button key={key} type="button"
          aria-pressed={key===choice} onClick={()=>choose(key)}>{i<9&&<small>{i+1} </small>}{label}</button>).slice(0,categories.length+2)}</div>
        <p>Working tray · stays here until you remove it</p>
        <div className="intake-grid">{options.slice(categories.length+2).map(([key,label])=><button key={key} type="button"
          aria-pressed={key===choice} onClick={()=>choose(key)}>{label}</button>)}</div>
        {link&&<label>Original image
          <select value={target?.id??''} onChange={e=>setParent(e.target.value)}>
            <option value="">Unlinked</option>
            {assets.map(a=><option key={a.id} value={a.id}>{a.title} · {a.createdAt}</option>)}
          </select></label>}
        <input aria-label="Tags" placeholder="Tags, e.g. portrait, project:summer" value={tags} onChange={e=>setTags(e.target.value)}/>
        {pending.length>1&&<label><input type="checkbox" checked={all} onChange={e=>setAll(e.target.checked)}/> Apply to all {pending.length} images</label>}
      </fieldset>
      {error&&<p role="alert">{error}</p>}
      <footer><button type="button" disabled={busy} onClick={onCancel}>Cancel</button>
        <button className="affirm" disabled={busy}>{busy?'Adding…':first.slot?'Add & use':working?'Add to Working':'Save to library'}</button></footer>
    </form>
  </dialog>;
}
