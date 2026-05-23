import { redirect } from "next/navigation";
import { GoogleSignInButton } from "@/components/auth/google-sign-in-button";
import { Card } from "@/components/ui/card";
import { Wordmark } from "@/components/ui/wordmark";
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
      redirect("/onboarding/map");
    }

    if (profile?.onboarding_complete) {
      redirect("/dashboard");
    }

    redirect("/onboarding/map");
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-ps-white px-6">
      <div className="w-full max-w-md space-y-8 text-center">
        {/* Wordmark */}
        <Wordmark size="lg" />

        {/* Hero copy */}
        <div className="space-y-3">
          <h1 className="font-display text-4xl font-extrabold -tracking-[1.5px] text-midnight">
            Your apartment hunt, scored.
          </h1>
          <p className="text-base text-ps-slate">
            Score any listing based on what actually matters to you — commute times, grocery runs,
            the stuff nobody puts in the ad.
          </p>
        </div>

        {/* Sign-in card on cloud surface */}
        <div className="rounded-card bg-cloud px-6 py-8">
          <Card className="border-0 bg-transparent shadow-none">
            <p className="mb-4 text-sm font-medium text-mist">
              Sign in to set your waypoints and start scoring
            </p>
            <GoogleSignInButton />
          </Card>
        </div>

        {/* Tagline footer */}
        <p className="text-xs font-medium uppercase tracking-[0.15em] text-mist">
          Built for students and young renters in Ontario
        </p>
      </div>
    </main>
  );
}