import assert from 'node:assert/strict';
import ts from 'typescript';
import {readFileSync} from 'node:fs';

async function load(name){
  const code=readFileSync(new URL('../src/lib/'+name+'.ts',import.meta.url),'utf8');
  const js=ts.transpile(code,{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022});
  return import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
}
const {filterLibrary}=await load('library');
const {backendAssetToStudio}=await load('backend-asset-mapper');
const asset=(id,category='generated',state='draft',vault=null)=>backendAssetToStudio({
  id:String(id),timestamp:Date.UTC(2026,9,1,14,50-id),image_url:'',thumb_url:'',
  library_category:category,curation_state:state,vault_category:vault,
},{assetUrl:x=>x});
const items=Array.from({length:50},(_,i)=>asset(i));
assert.deepEqual(filterLibrary(items,{sort:'oldest'}),[...items].reverse());
assert.deepEqual(filterLibrary([...items].reverse(),{}),items);
for(const sort of ['newest','oldest','title','model']){
  assert.deepEqual(new Set(filterLibrary(items,{scope:'recent',sort})),new Set(items.slice(0,36)));
}
const source=asset(51,'source','keeper','Poses');
const other=asset(52,'others','maybe');
const reject=asset(53,'generated','rejected');
const favorite=asset(54,'generated','final');
const work=asset(55,'working');
const all=[source,other,reject,favorite,work];
assert.deepEqual(filterLibrary(all,{}),[source,other,favorite]);
assert.equal(source.collection,'Source Images');
assert.deepEqual(filterLibrary(all,{scope:'imports',vault:'Poses'}),[source]);
assert.deepEqual(filterLibrary(all,{scope:'working'}),[work]);
assert.deepEqual(filterLibrary(all,{scope:'others',review:'maybe'}),[other]);
assert.deepEqual(filterLibrary(all,{scope:'generations',review:'rejected'}),[reject]);
assert.deepEqual(filterLibrary(all,{review:'keeper'}),[source,favorite]);
assert.deepEqual(filterLibrary(all,{review:'final'}),[favorite]);
console.log('Library regression checks passed');

const {photoLayout}=await load('library');
const photos=Array.from({length:1234},(_,i)=>({...items[i%50],id:String(i),aspect:[.44,.65,1,1.65,2.35][i%5]}));
for(const width of [340,570,840,1200]){
  for(const size of [115,192,270,420]){
    const {cells,height}=photoLayout(photos,width,size);
    const bottom=new Map();
    let y=0;
    assert.equal(cells.length,photos.length);
    for(const c of cells){
      assert.ok(c.top>=y&&c.left>=0&&c.left+c.width<=width+.001);
      assert.ok(Math.abs(c.width/c.height-c.asset.aspect)<.00001);
      assert.ok(c.top>=(bottom.get(c.left)??0)&&c.top+c.height<=height);
      bottom.set(c.left,c.top+c.height+7);
      y=c.top;
    }
  }
}
console.log('Masonry checks passed for 1,234 photos at 16 width and size combinations');
