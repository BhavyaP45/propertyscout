import type { ListingData } from "../../types/listing";
import type { ExtractionDiagnostics } from "../../lib/extract";
import { IconX } from "./icons";
import { DevPanel } from "./DevPanel";
import type { ScoreState } from "./constants";
import { STATE_LABELS } from "./constants";

interface FloatingButtonProps {
  scoreState: ScoreState;
  hasCoords: boolean;
  isLoading: boolean;
  canScore: boolean;
  errorMsg: string | null;
  onScore: () => void;
  open: boolean;
  devMode: boolean;
  onOpenDev: () => void;
  onCloseDev: () => void;
  listings: ListingData[];
  diagnostics: ExtractionDiagnostics;
  onRefresh: () => void;
}

export function FloatingButton({
  scoreState,
  hasCoords,
  isLoading,
  canScore,
  errorMsg,
  onScore,
  open,
  devMode,
  onOpenDev,
  onCloseDev,
  listings,
  diagnostics,
  onRefresh,
}: FloatingButtonProps) {
  return (
    <div className="sb-float-wrap">
      <button
        type="button"
        className={`sb-score-btn ${isLoading ? "sb-pulse" : ""}`}
        disabled={!canScore || isLoading}
        onClick={onScore}
        title={!hasCoords ? "No coordinates available" : STATE_LABELS[scoreState]}
      >
        {STATE_LABELS[scoreState]}
      </button>
      {errorMsg && <p className="sb-error-toast">{errorMsg}</p>}
      <button
        type="button"
        className="sb-dev-toggle-mini"
        onClick={onOpenDev}
        title="Open dev panel"
      >
        DEV
      </button>
      {open && devMode && (
        <div className="sb-panel">
          <div className="sb-panel-header">
            <span className="sb-panel-title">property<span className="sb-title-accent">scout</span></span>
            <div className="sb-header-actions">
              <button
                type="button"
                className="sb-dev-btn sb-dev-btn-on"
                onClick={onCloseDev}
                title="Close dev panel"
              >
                DEV
              </button>
              <button type="button" className="sb-close" onClick={onCloseDev}>
                <IconX size={16} />
              </button>
            </div>
          </div>
          <div className="sb-body">
            <DevPanel listings={listings} diagnostics={diagnostics} onRefresh={onRefresh} />
          </div>
        </div>
      )}
    </div>
  );
}
