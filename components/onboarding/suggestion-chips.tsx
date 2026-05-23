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
              ? "rounded-full border border-grape bg-grape px-3 py-1 text-sm text-white"
              : "rounded-full border border-[#E8E6EF] bg-white px-3 py-1 text-sm text-ps-slate hover:bg-cloud"
          }
          onClick={() => onToggle(chip)}
        >
          {chip}
        </button>
      ))}
    </div>
  );
}
