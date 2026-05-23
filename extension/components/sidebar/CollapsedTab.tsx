interface CollapsedTabProps {
  score: number;
  onOpen: () => void;
}

export function CollapsedTab({ score, onOpen }: CollapsedTabProps) {
  return (
    <button
      type="button"
      className="sb-tab"
      onClick={onOpen}
    >
      <span className="sb-tab-score">{score}</span>
      <span className="sb-tab-label">/ 100</span>
    </button>
  );
}
