import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type PatchShapeType = 'rect' | 'ellipse';
export type PatchTool = 'select' | 'rect' | 'ellipse';
export type PatchFitMode = 'exact' | 'contain' | 'cover' | 'stretch';

export interface PatchShape {
  id: string;
  type: PatchShapeType;
  x: number;
  y: number;
  width: number;
  height: number;
  subtract?: boolean;
}

export interface PatchSession {
  id: string;
  sourceAssetId: string;
  referenceAssetId?: string;
  patchAssetId?: string;
  patchDataUrl?: string;
  shapes: PatchShape[];
  invertMask: boolean;
  feather: number;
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
  setShapes: (shapes: PatchShape[]) => void;
  addShape: (shape: PatchShape) => void;
  updateShape: (id: string, patch: Partial<PatchShape>) => void;
  removeShape: (id: string) => void;
  setInvertMask: (v: boolean) => void;
  setFeather: (v: number) => void;
  setFitMode: (mode: PatchFitMode) => void;
  setTransform: (patch: Partial<Pick<PatchSession, 'offsetX' | 'offsetY' | 'scale' | 'opacity'>>) => void;
  setStatus: (status: PatchSession['status']) => void;
  resetPatchPlacement: () => void;
}

function createSession(sourceAssetId: string): PatchSession {
  return {
    id: `patch-${Date.now()}`,
    sourceAssetId,
    shapes: [],
    invertMask: false,
    feather: 8,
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
      setShapes: (shapes) =>
        set((state) => (state.session ? { session: { ...state.session, shapes } } : state)),
      addShape: (shape) =>
        set((state) =>
          state.session
            ? { session: { ...state.session, shapes: [...state.session.shapes, shape] } }
            : state,
        ),
      updateShape: (id, patch) =>
        set((state) =>
          state.session
            ? {
                session: {
                  ...state.session,
                  shapes: state.session.shapes.map((s) => (s.id === id ? { ...s, ...patch } : s)),
                },
              }
            : state,
        ),
      removeShape: (id) =>
        set((state) =>
          state.session
            ? {
                session: {
                  ...state.session,
                  shapes: state.session.shapes.filter((s) => s.id !== id),
                },
              }
            : state,
        ),
      setInvertMask: (invertMask) =>
        set((state) => (state.session ? { session: { ...state.session, invertMask } } : state)),
      setFeather: (feather) =>
        set((state) => (state.session ? { session: { ...state.session, feather } } : state)),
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
      name: 'ark-patch-studio-v1',
      partialize: (state) => ({
        open: state.open,
        session: state.session
          ? {
              ...state.session,
              // Keep localStorage light; data URLs are session-only
              patchDataUrl: undefined,
            }
          : null,
      }),
    },
  ),
);
