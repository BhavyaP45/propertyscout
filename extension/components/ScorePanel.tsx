import { useState } from "react";
import type { ScoreResult } from "../types/score";

interface ScorePanelProps {
  result: ScoreResult;
}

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

function scoreBarColor(score: number): string {
  if (score >= 75) return "#22c55e";
  if (score >= 50) return "#eab308";
  return "#ef4444";
}

export function ScorePanel({ result }: ScorePanelProps) {
  const [collapsed, setCollapsed] = useState(false);
  const barColor = scoreBarColor(result.score);

  return (
    <div className="pss-panel">
      <button
        type="button"
        className="pss-panel-header"
        onClick={() => setCollapsed((prev) => !prev)}
      >
        <span className="pss-score-label">Score: {result.score}/100</span>
        <span className="pss-collapse-toggle">{collapsed ? "+" : "-"}</span>
      </button>

      <div className="pss-bar-track">
        <div
          className="pss-bar-fill"
          style={{ width: `${result.score}%`, backgroundColor: barColor }}
        />
      </div>

      {collapsed ? null : (
        <div className="pss-detail">
          <section className="pss-section">
            <p className="pss-section-title">
              Commute ({Math.round(result.waypointProximity.score)}/50)
            </p>
            {result.waypointProximity.waypoints.length === 0 ? (
              <p className="pss-empty">No waypoints configured</p>
            ) : (
              result.waypointProximity.waypoints
                .sort((a, b) => b.effectiveWeight - a.effectiveWeight)
                .map((wp) => (
                  <p className="pss-item" key={`${wp.label}-${wp.placeType}`}>
                    <span className={wp.commuteScore > 0.5 ? "pss-good" : "pss-bad"}>
                      {wp.drivingDurationS === null ? "—" : wp.commuteScore > 0.5 ? "+" : "-"}
                    </span>{" "}
                    {wp.label}:{" "}
                    {wp.drivingDurationS !== null
                      ? `${formatDuration(wp.drivingDurationS)} drive`
                      : "route unavailable"}
                  </p>
                ))
            )}
          </section>

          <section className="pss-section">
            <p className="pss-section-title">
              Amenities ({Math.round(result.amenities.score)}/50)
            </p>
            {result.amenities.categories.length === 0 ? (
              <p className="pss-empty">No preference factors configured</p>
            ) : (
              result.amenities.categories
                .sort((a, b) => b.importanceWeight - a.importanceWeight)
                .map((cat) => {
                  if (cat.status === "error") {
                    return (
                      <p className="pss-item" key={cat.category}>
                        <span className="pss-neutral">—</span> {cat.label}: data unavailable
                      </p>
                    );
                  }

                  const importanceTag =
                    cat.importance !== "critical" ? ` (${cat.importance})` : "";

                  if (cat.foundCount === 0) {
                    return (
                      <p className="pss-item" key={cat.category}>
                        <span className="pss-bad">-</span> {cat.label}: none found within{" "}
                        {formatDistance(cat.searchRadiusM)}
                        {importanceTag}
                      </p>
                    );
                  }

                  const met = cat.foundCount >= cat.expectedCount;
                  return (
                    <p className="pss-item" key={cat.category}>
                      <span className={met ? "pss-good" : "pss-partial"}>
                        {met ? "+" : "~"}
                      </span>{" "}
                      {cat.label}: {cat.foundCount} found
                      {!met ? ` (${cat.expectedCount} expected)` : ""}
                      {importanceTag}
                    </p>
                  );
                })
            )}
          </section>
        </div>
      )}
    </div>
  );
}
