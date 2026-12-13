import type { StudioAsset } from '../types/studio';

export type LibraryScope = 'all' | 'recent' | 'imports' | 'generations' | 'others' | 'working' | 'vault';
export type Review = 'draft' | 'keeper' | 'final' | 'maybe' | 'rejected';
export const reviews: Record<Review,string> = {draft:'Unreviewed',maybe:'Maybe',keeper:'Keeper',final:'Favorite',rejected:'Rejected'};
export const reviewKeys: Record<string, Review> = {u:'draft',m:'maybe',k:'keeper',f:'final',x:'rejected'};
export function status(a: StudioAsset):Review {
  if(a.curationState && Object.hasOwn(reviews,a.curationState)) return a.curationState as Review;
  return a.keeper?'keeper':'draft';
}
export function origin(a:StudioAsset){
  if(a.libraryCategory) return a.libraryCategory;
  return isImportAsset(a)?'source':isGeneratedAsset(a)||a.model!=='Imported'?'generated':'others';
}
export type LibrarySort = 'newest' | 'oldest' | 'title' | 'model';
export interface LibraryQuery {
  search?: string;
  scope?: LibraryScope;
  collection?: string;
  model?: string;
  sort?: LibrarySort;
  recentLimit?: number;
  review?: Review | '';
  vault?: string;
  kind?: string;
  special?: boolean;
}

export function isImportAsset(asset: StudioAsset): boolean {
  return (
    asset.libraryCategory === 'source'
    || asset.collection === 'Imports'
    || asset.collection === 'Source Images'
    || asset.id.startsWith('demo-import-')
  );
}

export function isGeneratedAsset(asset: StudioAsset): boolean {
  return (
    asset.libraryCategory === 'generated'
    || asset.collection === 'New Generations'
    || asset.collection === 'Generated'
    || asset.id.startsWith('demo-generated-')
  );
}

/** All library surfaces share the same filtering rules and asset IDs. */
export function filterLibrary(assets: StudioAsset[], query: LibraryQuery): StudioAsset[] {
  const { scope = 'all', collection, model, search = '', sort = 'newest', recentLimit = 36 } = query;
  const needle = search.trim().toLocaleLowerCase();
  const matches = assets.filter((asset) => {
    if (!query.special) {
      const state = status(asset);
      if (query.review ? state !== query.review && !(query.review === 'keeper' && state === 'final') : state === 'rejected') return false;
      if (scope === 'working' ? origin(asset)!=='working' : origin(asset)==='working') return false;
      if (scope === 'others' && origin(asset)!=='others') return false;
      if (scope === 'vault' && !asset.vaultCategory) return false;
      if (query.vault && asset.vaultCategory !== query.vault) return false;
      if (query.kind && asset.assetType !== query.kind) return false;
    }
    if (scope === 'imports' && origin(asset)!=='source') return false;
    if (scope === 'generations' && origin(asset)!=='generated') return false;
    if (collection && collection !== 'All collections' && asset.collection !== collection) return false;
    if (model && model !== 'All models' && asset.model !== model) return false;
    if (!needle) return true;
    return [asset.title, asset.prompt, asset.collection, asset.vaultCategory, asset.assetType, asset.model, asset.id, String(asset.seed)]
      .join(' ').toLocaleLowerCase().includes(needle);
  });

  const time = (a:StudioAsset) => a.timestamp ?? (Date.parse(a.createdAt) || 0);
  const newest = (a:StudioAsset,b:StudioAsset) => time(b)-time(a) || b.id.localeCompare(a.id);
  const pool = scope==='recent' ? matches.sort(newest).slice(0,recentLimit) : matches;
  return pool.sort((a,b)=>{
    if(sort==='title') return a.title.localeCompare(b.title) || newest(a,b);
    if(sort==='model') return a.model.localeCompare(b.model) || newest(a,b);
    return sort==='oldest' ? -newest(a,b) : newest(a,b);
  });
}

const ratios: Record<StudioAsset['ratio'], number> = {
  '1:1': 1,
  '4:3': 4 / 3,
  '3:4': 3 / 4,
  '3:2': 3 / 2,
  '2:3': 2 / 3,
  '16:9': 16 / 9,
  '9:16': 9 / 16,
  '21:9': 21 / 9,
};

/** Single ratio source for mini tiles and the virtualized library. */
export function libraryAspect(asset: StudioAsset) {
  if(asset.aspect&&Number.isFinite(asset.aspect)&&asset.aspect>0)return asset.aspect;
  return ratios[asset.ratio] ?? 4 / 3;
}

/**
 * Optional 5,000-item browser stress test, clearly labeled.
 * Synthetic entries always resolve to their original preview asset before actions.
 * The real disk library is never touched.
 */
export function createStressLibrary(assets: StudioAsset[], count = 5000): StudioAsset[] {
  if (!assets.length) return [];
  return Array.from({ length: count }, (_, index) => {
    const source = assets[index % assets.length];
    return {
      ...source,
      id: `stress-${index}::${source.id}`,
      title: `${source.title} / Study ${String(index + 1).padStart(4, '0')}`,
    };
  });
}

export function resolveLibraryAssetId(id: string): string {
  return id.startsWith('stress-') ? id.slice(id.indexOf('::') + 2) : id;
}

/** Shortest-column placement keeps the sorted order top-to-bottom across the sheet. */
export function photoLayout(visible:StudioAsset[],available:number,size:number){
    const gap=7;
    const count=Math.max(1,Math.round((available+gap)/(size+gap)));
    const width=(available-gap*(count-1))/count;
    const heights=Array<number>(count).fill(0);
    const cells=visible.map((asset,index)=>{
      const col=heights.indexOf(Math.min(...heights));
      const top=heights[col];
      const height=width/libraryAspect(asset);
      heights[col]+=height+gap;
      return {asset,index,top,left:col*(width+gap),width,height};
    });
    return {cells,height:Math.max(...heights)};
}
