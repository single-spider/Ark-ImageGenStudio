import { AlertTriangle, CheckCircle2, Sparkles } from 'lucide-react';
import type { PatchFitMode } from '../../lib/patch-studio';

interface PatchCompatibilityProps {
  sourceWidth: number;
  sourceHeight: number;
  patchWidth: number;
  patchHeight: number;
  fitMode: PatchFitMode;
  onApplyRecommendedFit: (mode: PatchFitMode) => void;
}

export function PatchCompatibility({
  sourceWidth,
  sourceHeight,
  patchWidth,
  patchHeight,
  fitMode,
  onApplyRecommendedFit,
}: PatchCompatibilityProps) {
  if (!sourceWidth || !sourceHeight || !patchWidth || !patchHeight) {
    return (
      <div className="ark-patch-compat is-empty">
        Paste or import a replacement patch image to run geometry compatibility checks.
      </div>
    );
  }

  const exactMatch = sourceWidth === patchWidth && sourceHeight === patchHeight;
  const srcRatio = sourceWidth / sourceHeight;
  const patchRatio = patchWidth / patchHeight;
  const ratioDiff = Math.abs(srcRatio - patchRatio) / Math.max(0.01, srcRatio);
  const ratioMatch = ratioDiff <= 0.03;

  const srcPixels = sourceWidth * sourceHeight;
  const patchPixels = patchWidth * patchHeight;
  const scaleDeltaPct = Math.round(((patchPixels - srcPixels) / Math.max(1, srcPixels)) * 100);

  const recommended: PatchFitMode = exactMatch
    ? 'exact'
    : ratioMatch
      ? 'cover'
      : 'contain';

  return (
    <div className={`ark-patch-compat ${exactMatch ? 'is-exact' : ratioMatch ? 'is-good' : 'is-warn'}`}>
      <div className="ark-patch-compat-head">
        {exactMatch || ratioMatch ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
        <strong>
          {exactMatch
            ? 'Exact resolution match'
            : ratioMatch
              ? 'Aspect ratio matches'
              : 'Aspect ratio mismatch'}
        </strong>
      </div>
      <div className="ark-patch-compat-grid">
        <span>Dimensions</span>
        <code>{sourceWidth}×{sourceHeight} → {patchWidth}×{patchHeight}</code>
        <span>Exact match</span>
        <code>{exactMatch ? 'Yes' : 'No'}</code>
        <span>Aspect ratio</span>
        <code>{ratioMatch ? 'Match' : `Diff ${Math.round(ratioDiff * 100)}%`}</code>
        <span>Pixel delta</span>
        <code>{scaleDeltaPct >= 0 ? `+${scaleDeltaPct}%` : `${scaleDeltaPct}%`}</code>
        <span>Recommended</span>
        <code>{recommended}</code>
      </div>
      {fitMode !== recommended && (
        <button
          type="button"
          className="ark-patch-mini-btn"
          onClick={() => onApplyRecommendedFit(recommended)}
        >
          <Sparkles size={12} /> Apply {recommended} fit
        </button>
      )}
    </div>
  );
}
