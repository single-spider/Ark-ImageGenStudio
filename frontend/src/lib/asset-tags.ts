import {create} from 'zustand';
import {persist} from 'zustand/middleware';
type TagsState={byAsset:Record<string,string[]>;setTags:(id:string,tags:string[])=>void;syncTags:(entries:{id:string;tags:string[]}[])=>void};
export const normalizeTags=(tags:string[])=>Array.from(new Map(tags.map(t=>t.trim().replace(/\s+/g,' ').slice(0,60)).filter(Boolean).map(t=>[t.toLowerCase(),t])).values()).slice(0,30);
export const useAssetTags=create<TagsState>()(persist(set=>({
 byAsset:{},
 syncTags:entries=>set(s=>{const byAsset={...s.byAsset};for(const entry of entries){const cleaned=normalizeTags(entry.tags);if(cleaned.length)byAsset[entry.id]=cleaned;else delete byAsset[entry.id];}return {byAsset};}),
 setTags:(id,tags)=>set(s=>{const byAsset={...s.byAsset};const cleaned=normalizeTags(tags);if(cleaned.length)byAsset[id]=cleaned;else delete byAsset[id];return {byAsset};})
}),{name:'ark-asset-tags-v1',partialize:s=>({byAsset:s.byAsset})}));
export function matchesTagQuery(id:string,search:string,byAsset:Record<string,string[]>){
 const query=search.trim();if(!query.toLowerCase().startsWith('tag:'))return true;
 const term=query.slice(4).trim().toLowerCase();
 return (byAsset[id]??[]).some(t=>t.toLowerCase().includes(term));
}
