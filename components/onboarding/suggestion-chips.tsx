"use client";

const SUGGESTIONS = [
  "Green spaces",
  "Good schools",
  "Walkable",
  "Quiet street",
  "Transit access",
];

export function SuggestionChips({
  onAppend,
}: {
  onAppend: (text: string) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {SUGGESTIONS.map((chip) => (
        <button
          key={chip}
          type="button"
          className="rounded-full border border-slate-300 bg-white px-3 py-1 text-sm text-slate-700 hover:bg-slate-100"
          onClick={() => onAppend(chip)}
        >
          {chip}
        </button>
      ))}
    </div>
  );
}
