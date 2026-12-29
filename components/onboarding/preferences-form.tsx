"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { useForm } from "react-hook-form";
import { apiClient } from "@/lib/api/client";
import { clearExtensionScoreCache } from "@/lib/extension-bridge";
import { preferencesSchema } from "@/lib/validations/preferences.schema";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { SuggestionChips } from "@/components/onboarding/suggestion-chips";

type FormValues = z.infer<typeof preferencesSchema>;

const placeholder =
  "Describe what matters to you in a home and neighbourhood. For example: I need to be close to green space, prefer quiet residential streets, work from home so a dedicated office space is important...";

export function PreferencesForm({
  defaultText = "",
  defaultTags = [],
}: {
  defaultText?: string;
  defaultTags?: string[];
}) {
  const router = useRouter();
  const [selectedTags, setSelectedTags] = useState<string[]>(defaultTags);
  const form = useForm<FormValues>({
    resolver: zodResolver(preferencesSchema),
    defaultValues: {
      raw_preference_text: defaultText,
      preference_tags: defaultTags,
    },
  });

  const mutation = useMutation({
    mutationFn: async (payload: FormValues) => apiClient.updatePreferences(payload),
    onSuccess: async () => {
      await clearExtensionScoreCache();
      router.push("/dashboard");
      router.refresh();
    },
  });

  const value = form.watch("raw_preference_text") ?? "";

  const toggleTag = useCallback((tag: string) => {
    setSelectedTags((previous) => {
      const next = previous.includes(tag)
        ? previous.filter((existingTag) => existingTag !== tag)
        : [...previous, tag];
      form.setValue("preference_tags", next, { shouldValidate: true, shouldDirty: true });
      return next;
    });
  }, [form]);

  const onSubmit = form.handleSubmit(async (data) => {
    await mutation.mutateAsync({
      raw_preference_text: data.raw_preference_text,
      preference_tags: selectedTags,
    });
  });

  return (
    <form className="space-y-4" onSubmit={onSubmit}>
      <div>
        <label className="mb-2 block text-sm font-medium text-slate-700">
          Lifestyle preferences
        </label>
        <textarea
          className="min-h-56 w-full rounded-md border border-slate-300 bg-white p-3 text-sm outline-none focus:border-blue-500"
          placeholder={placeholder}
          maxLength={1000}
          {...form.register("raw_preference_text")}
        />
        <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
          <p>Optional. Up to 1000 characters.</p>
          <p>{value.length}/1000</p>
        </div>
        {form.formState.errors.raw_preference_text ? (
          <p className="mt-2 text-sm text-rose-600">
            {form.formState.errors.raw_preference_text.message}
          </p>
        ) : null}
      </div>

      <SuggestionChips selectedTags={selectedTags} onToggle={toggleTag} />

      <Button type="submit" disabled={mutation.isPending}>
        {mutation.isPending ? "Saving..." : "Finish Setup"}
      </Button>
      {mutation.error ? (
        <p className="text-sm text-rose-600">{mutation.error.message}</p>
      ) : null}
    </form>
  );
}
