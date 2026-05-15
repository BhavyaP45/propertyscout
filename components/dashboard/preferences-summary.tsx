"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiClient } from "@/lib/api/client";
import { Button } from "@/components/ui/button";
import { SuggestionChips } from "@/components/onboarding/suggestion-chips";

type Props = {
  rawPreferenceText: string | null;
  processedFactors: unknown;
  preferenceTags: string[] | null;
};

export function PreferencesSummary({ rawPreferenceText, processedFactors, preferenceTags }: Props) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(rawPreferenceText ?? "");
  const [selectedTags, setSelectedTags] = useState<string[]>(preferenceTags ?? []);

  const mutation = useMutation({
    mutationFn: async () =>
      apiClient.updatePreferences({
        raw_preference_text: text,
        preference_tags: selectedTags,
      }),
    onSuccess: () => setEditing(false),
  });

  const factors = Array.isArray(processedFactors) ? processedFactors : [];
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
        <div className="flex flex-wrap gap-2">
          {factors.map((factor, index) => (
            <span
              key={index}
              className="rounded-full bg-blue-50 px-3 py-1 text-xs font-medium text-blue-700"
            >
              {String(factor)}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}
