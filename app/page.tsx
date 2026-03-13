import { redirect } from "next/navigation";
import { GoogleSignInButton } from "@/components/auth/google-sign-in-button";
import { Card } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";

export default async function Home() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) {
    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("onboarding_complete")
      .eq("id", user.id)
      .maybeSingle();

    if (profileError) {
      console.error("Failed to load profile on landing page", profileError.message);
      // If we have a valid auth session but no profile row yet, treat this as
      // an incomplete onboarding state and send the user into the wizard.
      redirect("/onboarding/map");
    }

    if (profile?.onboarding_complete) {
      redirect("/dashboard");
    }

    redirect("/onboarding/map");
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-5xl items-center justify-center px-6">
      <Card className="w-full max-w-lg space-y-4 text-center">
        <p className="text-xs uppercase tracking-[0.24em] text-slate-500">Property Scout</p>
        <h1 className="text-3xl font-semibold text-slate-900">
          Find homes that match your daily life
        </h1>
        <p className="text-sm text-slate-600">
          Sign in to set your waypoints and preferences, then use your profile across Property Scout
          products.
        </p>
        <div className="pt-2">
          <GoogleSignInButton />
        </div>
      </Card>
    </main>
  );
}