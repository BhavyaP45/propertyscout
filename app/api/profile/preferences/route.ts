import { NextResponse } from "next/server";
import { createRouteClient } from "@/lib/supabase/route";
import { preferencesSchema } from "@/lib/validations/preferences.schema";

export async function PATCH(request: Request) {
  const supabase = createRouteClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const json = await request.json();
  const parsed = preferencesSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.message }, { status: 400 });
  }

  const { error } = await supabase
    .from("profiles")
    .update({
      raw_preference_text: parsed.data.raw_preference_text,
      preference_tags: parsed.data.preference_tags,
      onboarding_complete: true,
    })
    .eq("id", user.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ success: true });
}
