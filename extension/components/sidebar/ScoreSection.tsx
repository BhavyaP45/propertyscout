interface ScoreSectionProps {
  score: number;
  isLoading: boolean;
  onRescore: () => void;
}

export function ScoreSection({ score, isLoading, onRescore }: ScoreSectionProps) {
  return (
    <div className="sb-score-section">
      <div className="sb-arc-wrap">
        <svg className="sb-arc-svg" viewBox="0 0 140 78" fill="none">
          <path
            d="M 10 70 A 60 60 0 0 1 130 70"
            stroke="#E8E6EF"
            strokeWidth="6"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d="M 10 70 A 60 60 0 0 1 130 70"
            stroke="#FF8A29"
            strokeWidth="6"
            strokeLinecap="round"
            fill="none"
            strokeDasharray="188.5"
            strokeDashoffset={188.5 * (1 - score / 100)}
            className="sb-arc-fill"
          />
        </svg>
        <div className="sb-arc-label">
          <span className="sb-score-big">{score}</span>
          <span className="sb-score-of">/100</span>
        </div>
      </div>
      <button
        type="button"
        className={`sb-rescore ${isLoading ? "sb-pulse" : ""}`}
        disabled={isLoading}
        onClick={onRescore}
      >
        {isLoading ? "Rescoring..." : "Rescore"}
      </button>
    </div>
  );
}
