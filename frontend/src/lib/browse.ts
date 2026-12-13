import {create} from 'zustand';
import type {LibraryScope, LibrarySort, Review} from './library';
import {filterLibrary} from './library';
import {matchesTagQuery} from './asset-tags';
import type {StudioAsset} from '../types/studio';

const defaults = {search:'', review:'' as Review|'', vault:'', model:'', kind:'', collection:'', sort:'newest' as LibrarySort};
type Filters = typeof defaults;
type BrowserState = {
  scope: LibraryScope;
  tabs: Partial<Record<LibraryScope,Filters>>;
  switchTo: (scope:LibraryScope, reset?:boolean)=>void;
  update: (values:Partial<Filters>)=>void;
};
export const useBrowse=create<BrowserState>(set=>({
  scope:'generations',tabs:{},
  switchTo:(scope,reset)=>set(s=>({scope,tabs:reset?{...s.tabs,[scope]:defaults}:s.tabs})),
  update:values=>set(s=>({tabs:{...s.tabs,[s.scope]:{...defaults,...s.tabs[s.scope],...values}}})),
}));
export function useFilters(){
  const {scope,tabs,update,switchTo}=useBrowse();
  return {scope,filters:tabs[scope]??defaults,update,switchTo};
}
export function results(assets:StudioAsset[],scope:LibraryScope,filters:Filters,tags:Record<string,string[]>,special=false){
  const search=filters.search.trim();
  const pool=search.toLowerCase().startsWith('tag:')?assets.filter(a=>matchesTagQuery(a.id,search,tags)):assets;
  return filterLibrary(pool,{...filters,scope:special?'all':scope,special,model:special?'':filters.model,collection:special?'':filters.collection,search:pool===assets?search:''});
}
export const positions=new Map<string,number>();
