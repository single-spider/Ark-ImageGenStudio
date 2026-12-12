/** Shared clipboard helpers; called only by explicit user actions. */
export function pastedImages(data: DataTransfer | null): File[] {
 if(!data)return [];
 const files=Array.from(data.files).filter(f=>f.type.startsWith('image/'));
 return files.length?files:Array.from(data.items).filter(i=>i.kind==='file'&&i.type.startsWith('image/')).map(i=>i.getAsFile()).filter((f):f is File=>!!f);
}
export async function readClipboardImage(): Promise<File|null>{
 if(!navigator.clipboard?.read)throw Error('Clipboard reading unavailable');
 for(const item of await navigator.clipboard.read()){
  const type=item.types.find(t=>t.startsWith('image/'));
  if(type){const blob=await item.getType(type);return new File([blob],'clipboard-'+Date.now()+'.'+(type.split('/')[1]||'png'),{type});}
 } return null;
}
export async function writeClipboardPng(blob:Blob):Promise<void>{
 if(blob.type!=='image/png'||!navigator.clipboard?.write||typeof ClipboardItem==='undefined')throw Error('PNG clipboard writing unavailable');
 await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);
}
/**
 * Preserves user-gesture activation in Firefox/Safari/WebView2 by calling
 * navigator.clipboard.write synchronously with a Promise<Blob> inside the click turn.
 */
export async function writeClipboardPngPromise(makeBlob:()=>Promise<Blob>):Promise<void>{
 if(!navigator.clipboard?.write||typeof ClipboardItem==='undefined')throw Error('PNG clipboard writing unavailable');
 const promise=makeBlob();
 try{
  await navigator.clipboard.write([new ClipboardItem({'image/png':promise})]);
 }catch{
  const blob=await promise;
  if(blob.type!=='image/png')throw Error('Expected image/png blob');
  await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);
 }
}
