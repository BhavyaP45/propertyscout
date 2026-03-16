import { redirect } from "next/navigation";
import { PreferencesForm } from "@/components/onboarding/preferences-form";
import { Card } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";

export default async function PreferencesPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/");

  const { data: profile } = await supabase
    .from("profiles")
    .select("raw_preference_text, preference_tags, onboarding_complete")
    .eq("id", user.id)
    .single();

  if (profile?.onboarding_complete) redirect("/dashboard");

  return (
    <main className="mx-auto w-full max-w-3xl space-y-4 px-4 py-8">
      <Card>
        <h1 className="text-2xl font-semibold text-slate-900">Step 2: Lifestyle preferences</h1>
        <p className="mt-1 text-sm text-slate-600">
          Tell us what matters most in your home and neighborhood.
        </p>
      </Card>
      <Card>
        <PreferencesForm
          defaultText={profile?.raw_preference_text ?? ""}
          defaultTags={profile?.preference_tags ?? []}
        />
      </Card>
    </main>
  );
}
