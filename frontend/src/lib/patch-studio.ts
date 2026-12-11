import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type PatchTool = 'brush' | 'eraser' | 'lasso' | 'pan';
export type PatchFitMode = 'exact' | 'contain' | 'cover' | 'stretch';
export type MaskTint = 'purple' | 'red' | 'cyan' | 'black';

export interface PatchSession {
  id: string;
  sourceAssetId: string;
  referenceAssetId?: string;
  patchAssetId?: string;
  patchDataUrl?: string;
  invertMask: boolean;
  feather: number;
  brushSize: number;
  brushHardness: number;
  maskOpacity: number;
  maskTint: MaskTint;
  fitMode: PatchFitMode;
  offsetX: number;
  offsetY: number;
  scale: number;
  opacity: number;
  status: 'idle' | 'ready' | 'patched';
}

interface PatchStudioState {
  open: boolean;
  session: PatchSession | null;
  openForAsset: (assetId: string) => void;
  close: () => void;
  setReferenceAsset: (assetId?: string) => void;
  setPatchAsset: (assetId?: string) => void;
  setPatchDataUrl: (dataUrl?: string) => void;
  setInvertMask: (v: boolean) => void;
  setFeather: (v: number) => void;
  setBrush: (patch: Partial<Pick<PatchSession, 'brushSize' | 'brushHardness' | 'maskOpacity' | 'maskTint'>>) => void;
  setFitMode: (mode: PatchFitMode) => void;
  setTransform: (patch: Partial<Pick<PatchSession, 'offsetX' | 'offsetY' | 'scale' | 'opacity'>>) => void;
  setStatus: (status: PatchSession['status']) => void;
  resetPatchPlacement: () => void;
}

function createSession(sourceAssetId: string): PatchSession {
  return {
    id: `patch-${Date.now()}`,
    sourceAssetId,
    invertMask: false,
    feather: 6,
    brushSize: 48,
    brushHardness: 85,
    maskOpacity: 0.55,
    maskTint: 'red',
    fitMode: 'exact',
    offsetX: 0,
    offsetY: 0,
    scale: 1,
    opacity: 1,
    status: 'idle',
  };
}

export const usePatchStudio = create<PatchStudioState>()(
  persist(
    (set) => ({
      open: false,
      session: null,
      openForAsset: (assetId) =>
        set((state) => {
          if (state.session && state.session.sourceAssetId === assetId) {
            return { open: true };
          }
          return { open: true, session: createSession(assetId) };
        }),
      close: () => set({ open: false }),
      setReferenceAsset: (referenceAssetId) =>
        set((state) => (state.session ? { session: { ...state.session, referenceAssetId } } : state)),
      setPatchAsset: (patchAssetId) =>
        set((state) =>
          state.session
            ? {
                session: {
                  ...state.session,
                  patchAssetId,
                  patchDataUrl: undefined,
                  status: patchAssetId ? 'ready' : state.session.status,
                },
              }
            : state,
        ),
      setPatchDataUrl: (patchDataUrl) =>
        set((state) =>
          state.session
            ? {
                session: {
                  ...state.session,
                  patchDataUrl,
                  patchAssetId: undefined,
                  status: patchDataUrl ? 'ready' : 'idle',
                },
              }
            : state,
        ),
      setInvertMask: (invertMask) =>
        set((state) => (state.session ? { session: { ...state.session, invertMask } } : state)),
      setFeather: (feather) =>
        set((state) => (state.session ? { session: { ...state.session, feather } } : state)),
      setBrush: (patch) =>
        set((state) => (state.session ? { session: { ...state.session, ...patch } } : state)),
      setFitMode: (fitMode) =>
        set((state) => (state.session ? { session: { ...state.session, fitMode } } : state)),
      setTransform: (patch) =>
        set((state) => (state.session ? { session: { ...state.session, ...patch } } : state)),
      setStatus: (status) =>
        set((state) => (state.session ? { session: { ...state.session, status } } : state)),
      resetPatchPlacement: () =>
        set((state) =>
          state.session
            ? { session: { ...state.session, offsetX: 0, offsetY: 0, scale: 1, opacity: 1 } }
            : state,
        ),
    }),
    {
      name: 'ark-patch-studio-v2',
      partialize: (state) => ({
        open: false,
        session: state.session
          ? {
              ...state.session,
              patchDataUrl: undefined,
            }
          : null,
      }),
    },
  ),
);
