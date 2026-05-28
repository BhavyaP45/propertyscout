"use client";

const SUGGESTIONS = [
  "Green spaces",
  "Good schools",
  "Walkable",
  "Quiet street",
  "Transit access",
];

export function SuggestionChips({
  selectedTags,
  onToggle,
}: {
  selectedTags: string[];
  onToggle: (tag: string) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {SUGGESTIONS.map((chip) => (
        <button
          key={chip}
          type="button"
          className={
            selectedTags.includes(chip)
              ? "rounded-full border border-blue-700 bg-blue-700 px-3 py-1 text-sm text-white"
              : "rounded-full border border-slate-300 bg-white px-3 py-1 text-sm text-slate-700 hover:bg-slate-100"
          }
          onClick={() => onToggle(chip)}
        >
          {chip}
        </button>
      ))}
    </div>
  );
}
