import { useState } from "react";
import type { ScoreResponse } from "../lib/messages";
import type { ExtractionDiagnostics } from "../lib/extract";
import type { ListingData } from "../types/listing";
import type { ScoreResult } from "../types/score";
import type { ScoreState } from "./sidebar/constants";
import { STATE_LABELS } from "./sidebar/constants";
import { IconX } from "./sidebar/icons";
import { DevPanel } from "./sidebar/DevPanel";
import { ScoreSection } from "./sidebar/ScoreSection";
import { StrengthsWeaknesses } from "./sidebar/StrengthsWeaknesses";
import { CommuteSection } from "./sidebar/CommuteSection";
import { AmenitySection } from "./sidebar/AmenitySection";
import { CollapsedTab } from "./sidebar/CollapsedTab";

interface SidebarProps {
  listingData: ListingData;
  listings: ListingData[];
  diagnostics: ExtractionDiagnostics;
  onRefresh: () => void;
}

export function Sidebar({ listingData, listings, diagnostics, onRefresh }: SidebarProps) {
  const [scoreState, setScoreState] = useState<ScoreState>("idle");
  const [result, setResult] = useState<ScoreResult | null>(null);
  const [open, setOpen] = useState(false);
  const [devMode, setDevMode] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const hasCoords = Number.isFinite(listingData.lat) && Number.isFinite(listingData.lng);
  const isLoading = scoreState === "loading";
  const canScore = hasCoords && (scoreState === "idle" || scoreState === "error");

  const handleScore = () => {
    if (!canScore) return;

    setScoreState("loading");
    setErrorMsg(null);

    chrome.runtime.sendMessage(
      { type: "SCORE_LISTING", payload: listingData },
      (response?: ScoreResponse) => {
        if (chrome.runtime.lastError) {
          setScoreState("error");
          setErrorMsg("Background worker unreachable");
          return;
        }
        if (!response) {
          setScoreState("error");
          setErrorMsg("No response from scoring service");
          return;
        }
        if (!response.success) {
          const codeToState: Record<string, ScoreState> = {
            AUTH_EXPIRED: "auth_expired",
            RATE_LIMITED: "rate_limited",
            PROFILE_INCOMPLETE: "profile_incomplete",
          };
          setScoreState(codeToState[response.code] ?? "error");
          setErrorMsg(response.error);
          return;
        }

        setScoreState("idle");
        setResult({
          ...response.data,
          strengths: response.data.strengths ?? [],
          weaknesses: response.data.weaknesses ?? [],
        });
        setOpen(true);
      },
    );
  };

  const displayAddress = listingData.address?.trim() || null;

  /* --- pre-score state: floating button --- */
  if (!result) {
    return (
      <div className="sb-float-wrap">
        <button
          type="button"
          className={`sb-score-btn ${isLoading ? "sb-pulse" : ""}`}
          disabled={!canScore || isLoading}
          onClick={handleScore}
          title={!hasCoords ? "No coordinates available" : STATE_LABELS[scoreState]}
        >
          {STATE_LABELS[scoreState]}
        </button>
        {displayAddress && <p className="sb-address-hint">{displayAddress}</p>}
        {errorMsg && <p className="sb-error-toast">{errorMsg}</p>}
        <button
          type="button"
          className="sb-dev-toggle-mini"
          onClick={() => { setOpen(true); setDevMode(true); }}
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
                  onClick={() => { setDevMode(false); setOpen(false); }}
                  title="Close dev panel"
                >
                  DEV
                </button>
                <button type="button" className="sb-close" onClick={() => { setOpen(false); setDevMode(false); }}>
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

  if (!open) {
    return <CollapsedTab score={result.score} onOpen={() => setOpen(true)} />;
  }

  return (
    <div className="sb-panel">
      <div className="sb-panel-header">
        <span className="sb-panel-title">property<span className="sb-title-accent">scout</span></span>
        <div className="sb-header-actions">
          <button
            type="button"
            className={`sb-dev-btn ${devMode ? "sb-dev-btn-on" : ""}`}
            onClick={() => setDevMode((p) => !p)}
            title={devMode ? "Hide dev details" : "Show dev details"}
          >
            DEV
          </button>
          <button type="button" className="sb-close" onClick={() => setOpen(false)}>
            &times;
          </button>
        </div>
      </div>

      <ScoreSection score={result.score} isLoading={isLoading} onRescore={handleScore} />

      <div className="sb-body">
        {devMode ? (
          <DevPanel listings={listings} diagnostics={diagnostics} onRefresh={onRefresh} />
        ) : (
          <>
            <StrengthsWeaknesses strengths={result.strengths ?? []} weaknesses={result.weaknesses ?? []} />
            <CommuteSection score={result.waypointProximity.score} waypoints={result.waypointProximity.waypoints} />
            <AmenitySection score={result.amenities.score} categories={result.amenities.categories} />
          </>
        )}
      </div>
    </div>
  );
}
