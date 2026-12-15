import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type PatchTool = 'rect' | 'ellipse' | 'brush' | 'eraser' | 'lasso' | 'pan';
export type MaskMode = 'blackout' | 'keep';
export type BlackoutFill = '#000000' | '#808080' | '#ffffff';
export type PatchFitMode = 'exact' | 'contain' | 'cover' | 'stretch';
export type ColorMatchMode = 'off' | 'lab' | 'mkl' | 'poisson';

export interface CropBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PatchSession {
  id: string;
  sourceAssetId: string;
  referenceAssetIds: string[];
  maskDataUrl?: string;
  patchAssetId?: string;
  patchDataUrl?: string;
  maskMode: MaskMode;
  previewDim: number;
  blackoutFill: BlackoutFill;
  feather: number;
  brushSize: number;
  brushHardness: number;
  cropPaddingPct: number;
  activeCropBox: CropBox | null;
  fitMode: PatchFitMode;
  offsetX: number;
  offsetY: number;
  scale: number;
  opacity: number;
  patchBrightness: number;
  patchContrast: number;
  patchWarmth: number;
  colorMatchMode?: ColorMatchMode;
  colorMatchStrength?: number;
  status: 'idle' | 'ready' | 'patched';
}

interface PatchStudioState {
  open: boolean;
  session: PatchSession | null;
  openForAsset: (assetId: string) => void;
  reopen: () => void;
  close: () => void;
  setMaskDataUrl: (dataUrl?: string) => void;
  addReferenceAsset: (assetId: string) => void;
  removeReferenceAsset: (assetId: string) => void;
  setPatchAsset: (assetId?: string) => void;
  setPatchDataUrl: (dataUrl?: string) => void;
  setMaskMode: (mode: MaskMode) => void;
  setPreviewDim: (dim: number) => void;
  setBlackoutFill: (fill: BlackoutFill) => void;
  setFeather: (v: number) => void;
  setBrush: (patch: Partial<Pick<PatchSession, 'brushSize' | 'brushHardness'>>) => void;
  setCropPaddingPct: (pct: number) => void;
  setActiveCropBox: (box: CropBox | null) => void;
  setFitMode: (mode: PatchFitMode) => void;
  setTransform: (
    patch: Partial<
      Pick<
        PatchSession,
        | 'offsetX'
        | 'offsetY'
        | 'scale'
        | 'opacity'
        | 'patchBrightness'
        | 'patchContrast'
        | 'patchWarmth'
        | 'colorMatchMode'
        | 'colorMatchStrength'
      >
    >,
  ) => void;
  setStatus: (status: PatchSession['status']) => void;
  resetPatchPlacement: () => void;
}

function createSession(sourceAssetId: string): PatchSession {
  return {
    id: `patch-${Date.now()}`,
    sourceAssetId,
    referenceAssetIds: [],
    maskMode: 'blackout',
    previewDim: 0.8,
    blackoutFill: '#000000',
    feather: 10,
    brushSize: 56,
    brushHardness: 100,
    cropPaddingPct: 20,
    activeCropBox: null,
    fitMode: 'exact',
    offsetX: 0,
    offsetY: 0,
    scale: 1,
    opacity: 1,
    patchBrightness: 0,
    patchContrast: 0,
    patchWarmth: 0,
    colorMatchMode: 'lab',
    colorMatchStrength: 85,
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
          // Preserve pinned references across assets for fast multi-image workflows
          const refs = state.session?.referenceAssetIds ?? [];
          const next = createSession(assetId);
          next.referenceAssetIds = refs;
          return { open: true, session: next };
        }),
      reopen: () => set((state) => (state.session ? { open: true } : state)),
      close: () => set({ open: false }),
      setMaskDataUrl: (maskDataUrl) =>
        set((state) => (state.session ? { session: { ...state.session, maskDataUrl } } : state)),
      addReferenceAsset: (assetId) =>
        set((state) => {
          if (!state.session) return state;
          const prev = state.session.referenceAssetIds ?? [];
          if (prev.includes(assetId)) return state;
          return {
            session: {
              ...state.session,
              referenceAssetIds: [...prev, assetId].slice(-3),
            },
          };
        }),
      removeReferenceAsset: (assetId) =>
        set((state) =>
          state.session
            ? {
                session: {
                  ...state.session,
                  referenceAssetIds: (state.session.referenceAssetIds ?? []).filter((id) => id !== assetId),
                },
              }
            : state,
        ),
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
      setMaskMode: (maskMode) =>
        set((state) => (state.session ? { session: { ...state.session, maskMode } } : state)),
      setPreviewDim: (previewDim) =>
        set((state) => (state.session ? { session: { ...state.session, previewDim } } : state)),
      setBlackoutFill: (blackoutFill) =>
        set((state) => (state.session ? { session: { ...state.session, blackoutFill } } : state)),
      setFeather: (feather) =>
        set((state) => (state.session ? { session: { ...state.session, feather } } : state)),
      setBrush: (patch) =>
        set((state) => (state.session ? { session: { ...state.session, ...patch } } : state)),
      setCropPaddingPct: (cropPaddingPct) =>
        set((state) => (state.session ? { session: { ...state.session, cropPaddingPct } } : state)),
      setActiveCropBox: (activeCropBox) =>
        set((state) => (state.session ? { session: { ...state.session, activeCropBox } } : state)),
      setFitMode: (fitMode) =>
        set((state) => (state.session ? { session: { ...state.session, fitMode } } : state)),
      setTransform: (patch) =>
        set((state) => (state.session ? { session: { ...state.session, ...patch } } : state)),
      setStatus: (status) =>
        set((state) => (state.session ? { session: { ...state.session, status } } : state)),
      resetPatchPlacement: () =>
        set((state) =>
          state.session
            ? {
                session: {
                  ...state.session,
                  offsetX: 0,
                  offsetY: 0,
                  scale: 1,
                  opacity: 1,
                  patchBrightness: 0,
                  patchContrast: 0,
                  patchWarmth: 0,
                  colorMatchMode: 'lab',
                  colorMatchStrength: 85,
                },
              }
            : state,
        ),
    }),
    {
      name: 'ark-patch-studio-v3',
      partialize: (state) => ({
        open: false,
        session: state.session
          ? {
              ...state.session,
              patchDataUrl: undefined,
              // Keep compact mask PNG (<200KB) persisted across reloads
              maskDataUrl:
                state.session.maskDataUrl && state.session.maskDataUrl.length < 250_000
                  ? state.session.maskDataUrl
                  : undefined,
            }
          : null,
      }),
    },
  ),
);
