import type { WaypointScoreDetail } from "../../types/score";
import { IconCheck, IconX, IconMinus } from "./icons";
import { formatDuration, formatDistance, PLACE_TYPE_LABELS } from "./constants";

function WaypointRow({ wp }: { wp: WaypointScoreDetail }) {
  const indicatorClass = wp.drivingDurationS === null ? "sb-neutral" : wp.commuteScore > 0.5 ? "sb-good" : "sb-bad";
  const IndicatorIcon = wp.drivingDurationS === null ? IconMinus : wp.commuteScore > 0.5 ? IconCheck : IconX;

  return (
    <div className="sb-row">
      <div className="sb-row-main">
        <span className={indicatorClass}><IndicatorIcon size={16} /></span>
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

interface CommuteSectionProps {
  score: number;
  waypoints: WaypointScoreDetail[];
}

export function CommuteSection({ score, waypoints }: CommuteSectionProps) {
  const sorted = [...waypoints].sort((a, b) => b.effectiveWeight - a.effectiveWeight);

  return (
    <section className="sb-section">
      <div className="sb-section-header">
        <span className="sb-section-title">Commute</span>
        <span className="sb-section-score">{Math.round(score)} / 50</span>
      </div>
      {sorted.length === 0 ? (
        <p className="sb-empty">No waypoints configured</p>
      ) : (
        sorted.map((wp) => (
          <WaypointRow key={`${wp.label}-${wp.placeType}`} wp={wp} />
        ))
      )}
    </section>
  );
}
