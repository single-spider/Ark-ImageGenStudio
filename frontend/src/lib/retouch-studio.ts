import {create} from 'zustand';

interface RetouchState {
  assetId:string|null;
  openForAsset:(id:string)=>void;
  close:()=>void;
}
export const useRetouchStudio=create<RetouchState>(set=>({
  assetId:null,
  openForAsset:assetId=>set({assetId}),
  close:()=>set({assetId:null}),
}));
