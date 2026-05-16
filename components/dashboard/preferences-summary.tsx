"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiClient } from "@/lib/api/client";
import { Button } from "@/components/ui/button";
import { SuggestionChips } from "@/components/onboarding/suggestion-chips";
import type { ProcessedFactor } from "@/lib/process-preferences";

type Props = {
  rawPreferenceText: string | null;
  processedFactors: unknown;
  preferenceTags: string[] | null;
};

export function PreferencesSummary({ rawPreferenceText, processedFactors, preferenceTags }: Props) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(rawPreferenceText ?? "");
  const [selectedTags, setSelectedTags] = useState<string[]>(preferenceTags ?? []);
  const [factors, setFactors] = useState<ProcessedFactor[]>(parseProcessedFactors(processedFactors));

  const mutation = useMutation({
    mutationFn: async () =>
      apiClient.updatePreferences({
        raw_preference_text: text,
        preference_tags: selectedTags,
      }),
    onSuccess: (result) => {
      setFactors(parseProcessedFactors(result.processed_factors));
      setEditing(false);
    },
  });

  const toggleTag = (tag: string) => {
    setSelectedTags((previous) =>
      previous.includes(tag)
        ? previous.filter((existingTag) => existingTag !== tag)
        : [...previous, tag],
    );
  };

  return (
    <div className="space-y-3">
      {editing ? (
        <div className="space-y-2">
          <textarea
            className="min-h-40 w-full rounded border border-slate-300 p-3 text-sm"
            value={text}
            onChange={(event) => setText(event.target.value)}
            maxLength={1000}
          />
          <SuggestionChips selectedTags={selectedTags} onToggle={toggleTag} />
          <div className="flex gap-2">
            <Button onClick={() => mutation.mutate()} disabled={mutation.isPending}>
              Save
            </Button>
            <Button variant="outline" onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </div>
          {mutation.error ? (
            <p className="text-sm text-rose-600">{mutation.error.message}</p>
          ) : null}
        </div>
      ) : (
        <div className="space-y-2">
          <p className="rounded-md bg-slate-50 p-3 text-sm text-slate-700">
            {text || "No preferences saved yet."}
          </p>
          {selectedTags.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {selectedTags.map((tag) => (
                <span
                  key={tag}
                  className="rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-medium text-blue-700"
                >
                  {tag}
                </span>
              ))}
            </div>
          ) : null}
          <Button variant="outline" onClick={() => setEditing(true)}>
            Edit preferences
          </Button>
        </div>
      )}
      {factors.length > 0 ? (
        <div className="space-y-2">
          {factors.map((factor, index) => (
            <div
              key={index}
              className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
            >
              <div className="flex items-center gap-2">
                <span className="font-semibold text-slate-900">
                  {formatCategoryLabel(factor.category)}
                </span>
                <span className={importanceClassName(factor.importance)}>
                  {factor.importance.toUpperCase()}
                </span>
              </div>
              <p className="mt-1 text-slate-700">{factor.notes}</p>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function parseProcessedFactors(value: unknown): ProcessedFactor[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.filter(isProcessedFactor);
}

function isProcessedFactor(value: unknown): value is ProcessedFactor {
  if (!value || typeof value !== "object") {
    return false;
  }

  const factor = value as Record<string, unknown>;
  return (
    typeof factor.category === "string" &&
    typeof factor.notes === "string" &&
    (factor.importance === "critical" ||
      factor.importance === "high" ||
      factor.importance === "medium" ||
      factor.importance === "low")
  );
}

function formatCategoryLabel(category: string): string {
  return category
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function importanceClassName(importance: ProcessedFactor["importance"]): string {
  switch (importance) {
    case "critical":
      return "rounded px-2 py-0.5 text-xs font-medium bg-rose-100 text-rose-700";
    case "high":
      return "rounded px-2 py-0.5 text-xs font-medium bg-orange-100 text-orange-700";
    case "medium":
      return "rounded px-2 py-0.5 text-xs font-medium bg-amber-100 text-amber-700";
    case "low":
      return "rounded px-2 py-0.5 text-xs font-medium bg-emerald-100 text-emerald-700";
    default:
      return "rounded px-2 py-0.5 text-xs font-medium bg-slate-100 text-slate-700";
  }
}
