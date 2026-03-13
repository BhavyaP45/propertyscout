"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiClient } from "@/lib/api/client";
import { Button } from "@/components/ui/button";

type Props = {
  rawPreferenceText: string | null;
  processedFactors: unknown;
};

export function PreferencesSummary({ rawPreferenceText, processedFactors }: Props) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(rawPreferenceText ?? "");

  const mutation = useMutation({
    mutationFn: async () => apiClient.updatePreferences(text),
    onSuccess: () => setEditing(false),
  });

  const factors = Array.isArray(processedFactors) ? processedFactors : [];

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
          <div className="flex gap-2">
            <Button onClick={() => mutation.mutate()} disabled={mutation.isPending}>
              Save
            </Button>
            <Button variant="outline" onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="rounded-md bg-slate-50 p-3 text-sm text-slate-700">
            {text || "No preferences saved yet."}
          </p>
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
