import { useState } from "react";
import type { ScoreResponse } from "../lib/messages";
import type { ListingData } from "../types/listing";
import type { ScoreResult, WaypointScoreDetail, CategoryScoreDetail } from "../types/score";

interface SidebarProps {
  listingData: ListingData;
}

type ScoreState = "idle" | "loading" | "error" | "auth_expired" | "rate_limited" | "profile_incomplete";

const formatDuration = (seconds: number): string => {
  if (!Number.isFinite(seconds)) return "n/a";
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  if (!remainder) return `${hours}h`;
  return `${hours}h ${remainder}m`;
};

const formatDistance = (meters: number): string => {
  if (!Number.isFinite(meters)) return "n/a";
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
};

function scoreColor(score: number): string {
  if (score >= 75) return "#22c55e";
  if (score >= 50) return "#eab308";
  return "#ef4444";
}

const PLACE_TYPE_LABELS: Record<string, string> = {
  work: "Work",
  school: "School",
  medical: "Medical",
  family: "Family",
  other: "Other",
};

const STATE_LABELS: Record<ScoreState, string> = {
  idle: "Score This Listing",
  loading: "Scoring...",
  error: "Retry Score",
  auth_expired: "Sign in to score",
  rate_limited: "Daily limit reached",
  profile_incomplete: "Complete profile first",
};

function WaypointRow({ wp }: { wp: WaypointScoreDetail }) {
  const indicator = wp.drivingDurationS === null ? "—" : wp.commuteScore > 0.5 ? "+" : "-";
  const indicatorClass = wp.drivingDurationS === null ? "sb-neutral" : wp.commuteScore > 0.5 ? "sb-good" : "sb-bad";

  return (
    <div className="sb-row">
      <div className="sb-row-main">
        <span className={indicatorClass}>{indicator}</span>
        <span className="sb-row-label">{wp.label}</span>
        <span className="sb-type-badge">{PLACE_TYPE_LABELS[wp.placeType] ?? wp.placeType}</span>
      </div>
      <div className="sb-row-details">
        {wp.drivingDurationS !== null ? (
          <>
            <span>{formatDuration(wp.drivingDurationS)} drive</span>
            <span className="sb-sep">|</span>
            <span>{wp.drivingDistanceM !== null ? formatDistance(wp.drivingDistanceM) : "n/a"}</span>
          </>
        ) : (
          <span className="sb-muted">Route unavailable</span>
        )}
        <span className="sb-sep">|</span>
        <span className="sb-muted">
          {"*".repeat(wp.priority)} priority
        </span>
        <span className="sb-sep">|</span>
        <span className="sb-muted">
          score: {(wp.commuteScore * 100).toFixed(0)}%
        </span>
      </div>
    </div>
  );
}

function AmenityRow({ cat }: { cat: CategoryScoreDetail }) {
  if (cat.status === "error") {
    return (
      <div className="sb-row">
        <div className="sb-row-main">
          <span className="sb-neutral">—</span>
          <span className="sb-row-label">{cat.label}</span>
        </div>
        <div className="sb-row-details">
          <span className="sb-error-text">Data unavailable</span>
        </div>
      </div>
    );
  }

  const met = cat.foundCount >= cat.expectedCount;
  const indicator = cat.foundCount === 0 ? "-" : met ? "+" : "~";
  const indicatorClass = cat.foundCount === 0 ? "sb-bad" : met ? "sb-good" : "sb-partial";

  return (
    <div className="sb-row">
      <div className="sb-row-main">
        <span className={indicatorClass}>{indicator}</span>
        <span className="sb-row-label">{cat.label}</span>
        <span className="sb-importance-badge" data-importance={cat.importance}>
          {cat.importance}
        </span>
      </div>
      <div className="sb-row-details">
        <span>
          {cat.foundCount} found{!met && cat.foundCount > 0 ? ` / ${cat.expectedCount} expected` : ""}
        </span>
        <span className="sb-sep">|</span>
        <span>within {formatDistance(cat.searchRadiusM)}</span>
        <span className="sb-sep">|</span>
        <span className="sb-muted">
          score: {(cat.categoryScore * 100).toFixed(0)}%
        </span>
      </div>
      {cat.topAmenities.length > 0 && (
        <div className="sb-amenity-list">
          {cat.topAmenities.slice(0, 3).map((a, i) => (
            <span key={i} className="sb-amenity-chip">
              {a.name} ({formatDistance(a.straightLineDistanceM)})
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

export function Sidebar({ listingData }: SidebarProps) {
  const [scoreState, setScoreState] = useState<ScoreState>("idle");
  const [result, setResult] = useState<ScoreResult | null>(null);
  const [open, setOpen] = useState(false);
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
        setResult(response.data);
        setOpen(true);
      },
    );
  };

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
        {errorMsg && <p className="sb-error-toast">{errorMsg}</p>}
      </div>
    );
  }

  const barColor = scoreColor(result.score);
  const sortedWaypoints = [...result.waypointProximity.waypoints].sort(
    (a, b) => b.effectiveWeight - a.effectiveWeight,
  );
  const sortedCategories = [...result.amenities.categories].sort(
    (a, b) => b.importanceWeight - a.importanceWeight,
  );

  if (!open) {
    return (
      <button
        type="button"
        className="sb-tab"
        onClick={() => setOpen(true)}
        style={{ borderLeftColor: barColor }}
      >
        <span className="sb-tab-score" style={{ color: barColor }}>{result.score}</span>
        <span className="sb-tab-label">/ 100</span>
      </button>
    );
  }

  return (
    <div className="sb-panel">
      <div className="sb-panel-header">
        <span className="sb-panel-title">PropertyScout</span>
        <button type="button" className="sb-close" onClick={() => setOpen(false)}>
          &times;
        </button>
      </div>

      <div className="sb-score-section">
        <div className="sb-score-big" style={{ color: barColor }}>{result.score}</div>
        <div className="sb-score-of">/ 100</div>
        <div className="sb-bar-track">
          <div className="sb-bar-fill" style={{ width: `${result.score}%`, backgroundColor: barColor }} />
        </div>
        <button
          type="button"
          className={`sb-rescore ${isLoading ? "sb-pulse" : ""}`}
          disabled={isLoading}
          onClick={handleScore}
        >
          {isLoading ? "Rescoring..." : "Rescore"}
        </button>
      </div>

      <div className="sb-body">
        <section className="sb-section">
          <div className="sb-section-header">
            <span className="sb-section-title">Commute</span>
            <span className="sb-section-score">{Math.round(result.waypointProximity.score)} / 50</span>
          </div>
          {sortedWaypoints.length === 0 ? (
            <p className="sb-empty">No waypoints configured</p>
          ) : (
            sortedWaypoints.map((wp) => (
              <WaypointRow key={`${wp.label}-${wp.placeType}`} wp={wp} />
            ))
          )}
        </section>

        <section className="sb-section">
          <div className="sb-section-header">
            <span className="sb-section-title">Amenities</span>
            <span className="sb-section-score">{Math.round(result.amenities.score)} / 50</span>
          </div>
          {sortedCategories.length === 0 ? (
            <p className="sb-empty">No preference factors configured</p>
          ) : (
            sortedCategories.map((cat) => (
              <AmenityRow key={cat.category} cat={cat} />
            ))
          )}
        </section>
      </div>
    </div>
  );
}
