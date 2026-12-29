import { useMemo, useState } from "react";
import type { Personal } from "../lib/taste";
import type { ScoreResponse, SummaryResponse } from "../lib/messages";
import type { ExtractionDiagnostics } from "../lib/extract";
import type { ListingData } from "../types/listing";
import type { ScoreResult, WaypointScoreDetail, CategoryScoreDetail } from "../types/score";

interface SidebarProps {
  listingData: ListingData;
  listings: ListingData[];
  diagnostics: ExtractionDiagnostics;
  onRefresh: () => void;
}

type ScoreState = "idle" | "loading" | "error" | "auth_expired" | "rate_limited" | "profile_incomplete";

const FIELD_KEYS: Array<keyof ListingData> = [
  "address",
  "propertyType",
  "description",
  "lat",
  "lng",
  "mlsNumber",
];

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

const listingKey = (listing: ListingData) =>
  listing.mlsNumber?.trim().toLowerCase() || listing.address.trim().toLowerCase();

/* ---------- sub-components ---------- */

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
        <span className="sb-muted">{"*".repeat(wp.priority)} priority</span>
        <span className="sb-sep">|</span>
        <span className="sb-muted">score: {(wp.commuteScore * 100).toFixed(0)}%</span>
      </div>
    </div>
  );
}

function AmenityRow({ cat }: { cat: CategoryScoreDetail }) {
  if (cat.status === "error") {
    return (
      <div className="sb-row">
        <div className="sb-row-main">
          <span className="sb-neutral">{"—"}</span>
          <span className="sb-row-label">{cat.label}</span>
        </div>
        <div className="sb-row-details">
          <span className="sb-error-text">Data unavailable</span>
        </div>
      </div>
    );
  }

  const met = cat.foundCount >= cat.expectedCount;
  const avoid = cat.direction === "avoid";
  const best = avoid ? cat.foundCount === 0 : met;
  const worst = avoid ? met : cat.foundCount === 0;
  const indicator = worst ? "-" : best ? "+" : "~";
  const indicatorClass = worst ? "sb-bad" : best ? "sb-good" : "sb-partial";

  return (
    <div className="sb-row">
      <div className="sb-row-main">
        <span className={indicatorClass}>{indicator}</span>
        <span className="sb-row-label">{avoid ? `Avoid: ${cat.label}` : cat.label}</span>
        <span className="sb-importance-badge" data-importance={cat.importance}>{cat.importance}</span>
      </div>
      <div className="sb-row-details">
        <span>
          {cat.foundCount} found{!avoid && !met && cat.foundCount > 0 ? ` / ${cat.expectedCount} expected` : ""}
        </span>
        <span className="sb-sep">|</span>
        <span>within {formatDistance(cat.searchRadiusM)}</span>
        <span className="sb-sep">|</span>
        <span className="sb-muted">score: {(cat.categoryScore * 100).toFixed(0)}%</span>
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

function DevPanel({
  listings,
  diagnostics,
  onRefresh,
}: {
  listings: ListingData[];
  diagnostics: ExtractionDiagnostics;
  onRefresh: () => void;
}) {
  const refreshedLabel = useMemo(() => {
    const d = new Date(diagnostics.refreshedAt);
    return Number.isNaN(d.getTime()) ? "unknown" : d.toLocaleTimeString();
  }, [diagnostics.refreshedAt]);

  const sorted = useMemo(
    () => [...listings].sort((a, b) => (a.address || "").localeCompare(b.address || "")),
    [listings],
  );

  return (
    <div className="sb-dev">
      {/* Extraction summary */}
      <div className="sb-dev-block">
        <div className="sb-dev-block-header">
          <span className="sb-dev-block-title">Extraction</span>
          <button type="button" className="sb-dev-refresh" onClick={onRefresh}>Refresh</button>
        </div>
        <div className="sb-dev-grid">
          <span>page type</span><span>{diagnostics.pageType}</span>
          <span>pathname</span><span className="sb-dev-mono">{diagnostics.pathname}</span>
          <span>last refresh</span><span>{refreshedLabel}</span>
        </div>
      </div>

      {/* Source counts */}
      <div className="sb-dev-block">
        <span className="sb-dev-block-title">Source Counts</span>
        <div className="sb-dev-grid">
          <span>cards matched</span><span>{diagnostics.sourceCounts.cardsMatched}</span>
          <span>from cards</span><span>{diagnostics.sourceCounts.cardListings}</span>
          <span>from detail</span><span>{diagnostics.sourceCounts.detailListings}</span>
          <span>from json-ld</span><span>{diagnostics.sourceCounts.jsonLdListings}</span>
          <span>from inline</span><span>{diagnostics.sourceCounts.inlineListings}</span>
          <span>before dedupe</span><span>{diagnostics.sourceCounts.totalBeforeDedupe}</span>
          <span>after dedupe</span><span>{diagnostics.sourceCounts.totalAfterDedupe}</span>
        </div>
      </div>

      {/* Geocoding */}
      <div className="sb-dev-block">
        <span className="sb-dev-block-title">Geocoding</span>
        <div className="sb-dev-grid">
          <span>attempted</span><span>{diagnostics.geocoding.attempted}</span>
          <span>succeeded</span><span>{diagnostics.geocoding.succeeded}</span>
          <span>failed</span><span>{diagnostics.geocoding.failed}</span>
          <span>cache hits</span><span>{diagnostics.geocoding.cachedHits}</span>
          <span>cache misses</span><span>{diagnostics.geocoding.cachedMisses}</span>
          <span>in-flight</span><span>{diagnostics.geocoding.inFlight}</span>
        </div>
      </div>

      {/* Selector signals */}
      <div className="sb-dev-block">
        <span className="sb-dev-block-title">Selector Signals</span>
        <div className="sb-dev-grid">
          <span>address selector</span><span>{diagnostics.selectorSignals.hasListingAddress ? "found" : "missing"}</span>
          <span>type selector</span><span>{diagnostics.selectorSignals.hasListingType ? "found" : "missing"}</span>
          <span>description</span><span>{diagnostics.selectorSignals.hasListingDescription ? "found" : "missing"}</span>
          <span>json-ld scripts</span><span>{diagnostics.selectorSignals.jsonLdScripts}</span>
          <span>inline scanned</span><span>{diagnostics.selectorSignals.inlineScriptsScanned}</span>
        </div>
      </div>

      {/* Per-listing fields */}
      <div className="sb-dev-block">
        <span className="sb-dev-block-title">Listings ({sorted.length})</span>
        {sorted.length === 0 ? (
          <p className="sb-muted" style={{ fontSize: 11 }}>No listings extracted</p>
        ) : (
          sorted.map((listing, idx) => (
            <div key={`${listing.mlsNumber ?? "no-mls"}-${listing.address}-${idx}`} className="sb-dev-listing">
              <span className="sb-dev-listing-title">Listing {idx + 1}</span>
              <div className="sb-dev-field-grid">
                {FIELD_KEYS.map((field) => {
                  const value = listing[field];
                  const isNull = value == null;
                  const source =
                    diagnostics.listingFieldSources[listingKey(listing)]?.[field] ??
                    ((field === "lat" || field === "lng") && isNull ? "unresolved" : "unknown");
                  return (
                    <div key={field} className="sb-dev-field-row">
                      <span className="sb-dev-field-key">{field}</span>
                      <span className={isNull ? "sb-dev-field-val sb-dev-null" : "sb-dev-field-val"}>
                        {isNull ? "null" : String(value)}
                        <span className="sb-dev-field-source">{source}</span>
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

/* ---------- main ---------- */

export function Sidebar({ listingData, listings, diagnostics, onRefresh }: SidebarProps) {
  const [scoreState, setScoreState] = useState<ScoreState>("idle");
  const [result, setResult] = useState<ScoreResult | null>(null);
  const [open, setOpen] = useState(false);
  const [devMode, setDevMode] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [personal, setPersonal] = useState<Personal | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);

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
        setPersonal(response.personal);
        setSummaryError(null);
        setOpen(true);
      },
    );
  };

  const handleSummarize = () => {
    if (!result || summaryLoading) return;
    setSummaryLoading(true);
    setSummaryError(null);
    chrome.runtime.sendMessage(
      { type: "SUMMARIZE_LISTING", payload: { listing: listingData, score: result } },
      (response?: SummaryResponse) => {
        setSummaryLoading(false);
        if (chrome.runtime.lastError || !response) {
          setSummaryError("Background worker unreachable");
        } else if (!response.success) {
          setSummaryError(response.error);
        } else {
          setResult((current) => (current === result ? { ...current, summary: response.data } : current));
        }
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
        {/* dev-only panel when no score yet */}
        {open && devMode && !result && (
          <div className="sb-panel">
            <div className="sb-panel-header">
              <span className="sb-panel-title">PropertyScout</span>
              <div className="sb-header-actions">
                <button
                  type="button"
                  className={`sb-dev-btn ${devMode ? "sb-dev-btn-on" : ""}`}
                  onClick={() => { setDevMode(false); setOpen(false); }}
                  title="Close dev panel"
                >
                  DEV
                </button>
                <button type="button" className="sb-close" onClick={() => { setOpen(false); setDevMode(false); }}>
                  &times;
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

  const barColor = scoreColor(result.score);
  const sortedWaypoints = [...result.waypointProximity.waypoints].sort(
    (a, b) => b.effectiveWeight - a.effectiveWeight,
  );
  const sortedCategories = [...result.amenities.categories].sort(
    (a, b) => b.importanceWeight - a.importanceWeight,
  );

  /* --- collapsed tab --- */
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

  /* --- full panel --- */
  return (
    <div className="sb-panel">
      <div className="sb-panel-header">
        <span className="sb-panel-title">PropertyScout</span>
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

      <div className="sb-score-section">
        <div className="sb-score-big" style={{ color: barColor }}>{result.score}</div>
        <div className="sb-score-of">/ 100</div>
        {displayAddress && <div className="sb-address">{displayAddress}</div>}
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
        {personal && ("error" in personal
          ? <p className="sb-error-text sb-notice">{personal.error}</p>
          : <p className="sb-notice">For your taste: <strong>{personal.score}</strong> / 100, learned from {personal.picks} picks</p>)}
        {errorMsg && <p className="sb-error-text sb-notice">{errorMsg} Showing the earlier score.</p>}
        {result.amenitiesStaleSince && (
          <p className="sb-error-text sb-notice">
            Map servers are down. Amenities are from {new Date(result.amenitiesStaleSince).toLocaleDateString()}.
          </p>
        )}
      </div>

      <div className="sb-body">
        {devMode ? (
          <DevPanel listings={listings} diagnostics={diagnostics} onRefresh={onRefresh} />
        ) : (
          <>
            {!result.summary && (
              <section className="sb-section">
                <button type="button" className="sb-rescore" disabled={summaryLoading || isLoading} onClick={handleSummarize}>
                  {summaryLoading ? "Writing summary..." : "Write AI summary"}
                </button>
                {summaryError && <p className="sb-error-text sb-notice">{summaryError}</p>}
              </section>
            )}

            {(result.summary?.strengths ?? []).length > 0 && (
              <section className="sb-section">
                <div className="sb-section-header">
                  <span className="sb-section-title">Strengths</span>
                </div>
                {(result.summary?.strengths ?? []).map((s, i) => (
                  <div key={i} className="sb-narrative-item sb-narrative-strength">
                    <span className="sb-good">+</span>
                    <span>{s}</span>
                  </div>
                ))}
              </section>
            )}

            {(result.summary?.weaknesses ?? []).length > 0 && (
              <section className="sb-section">
                <div className="sb-section-header">
                  <span className="sb-section-title">Weaknesses</span>
                </div>
                {(result.summary?.weaknesses ?? []).map((w, i) => (
                  <div key={i} className="sb-narrative-item sb-narrative-weakness">
                    <span className="sb-bad">-</span>
                    <span>{w}</span>
                  </div>
                ))}
              </section>
            )}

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
          </>
        )}
      </div>
    </div>
  );
}
