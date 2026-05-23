import type { CategoryScoreDetail } from "../../types/score";
import { IconCheck, IconX, IconMinus } from "./icons";
import { formatDistance } from "./constants";

function AmenityRow({ cat }: { cat: CategoryScoreDetail }) {
  if (cat.status === "error") {
    return (
      <div className="sb-row">
        <div className="sb-row-main">
          <span className="sb-neutral"><IconMinus size={16} /></span>
          <span className="sb-row-label">{cat.label}</span>
        </div>
        <div className="sb-row-details">
          <span className="sb-error-text">Data unavailable</span>
        </div>
      </div>
    );
  }

  const met = cat.foundCount >= cat.expectedCount;
  const indicatorClass = cat.foundCount === 0 ? "sb-bad" : met ? "sb-good" : "sb-partial";
  const IndicatorIcon = cat.foundCount === 0 ? IconX : met ? IconCheck : IconMinus;

  return (
    <div className="sb-row">
      <div className="sb-row-main">
        <span className={indicatorClass}><IndicatorIcon size={16} /></span>
        <span className="sb-row-label">{cat.label}</span>
        <span className="sb-importance-badge" data-importance={cat.importance}>{cat.importance}</span>
      </div>
      <div className="sb-row-details">
        <span>
          {cat.foundCount} found{!met && cat.foundCount > 0 ? ` / ${cat.expectedCount} expected` : ""}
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

interface AmenitySectionProps {
  score: number;
  categories: CategoryScoreDetail[];
}

export function AmenitySection({ score, categories }: AmenitySectionProps) {
  const sorted = [...categories].sort((a, b) => b.importanceWeight - a.importanceWeight);

  return (
    <section className="sb-section">
      <div className="sb-section-header">
        <span className="sb-section-title">Amenities</span>
        <span className="sb-section-score">{Math.round(score)} / 50</span>
      </div>
      {sorted.length === 0 ? (
        <p className="sb-empty">No preference factors configured</p>
      ) : (
        sorted.map((cat) => (
          <AmenityRow key={cat.category} cat={cat} />
        ))
      )}
    </section>
  );
}
