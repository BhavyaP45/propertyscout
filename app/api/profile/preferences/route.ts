import { NextResponse } from "next/server";
import { createRouteClient } from "@/lib/supabase/route";
import { preferencesSchema } from "@/lib/validations/preferences.schema";
import { assessPromptInjection } from "@/lib/security/prompt-injection";
import { processPreferences } from "@/lib/process-preferences";
import type { ProcessedFactor } from "@/lib/types/processed-factors";
import type { Json } from "@/types/database.types";

export async function PATCH(request: Request) {
  const supabase = await createRouteClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const json = await request.json();
  const parsed = preferencesSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.message }, { status: 400 });
  }

  const assessment = assessPromptInjection(parsed.data.raw_preference_text);
  if (assessment.isBlocked) {
    return NextResponse.json({ error: "Input contains disallowed content" }, { status: 400 });
  }

  let processedFactors: ProcessedFactor[];
  try {
    processedFactors = await processPreferences({
      rawPreferenceText: assessment.cleanedText,
      preferenceTags: parsed.data.preference_tags,
    });
  } catch (err) {
    console.error("Failed to process preference factors with Claude", err);
    return NextResponse.json(
      { error: "We couldn't read your preferences just now, so nothing was saved. Please try again." },
      { status: 502 },
    );
  }

  const { data, error } = await supabase
    .from("profiles")
    .update({
      raw_preference_text: assessment.cleanedText,
      preference_tags: parsed.data.preference_tags,
      processed_factors: processedFactors as unknown as Json,
      onboarding_complete: true,
    })
    .eq("id", user.id)
    .select("processed_factors")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({
    success: true,
    processed_factors: data.processed_factors,
  });
}
