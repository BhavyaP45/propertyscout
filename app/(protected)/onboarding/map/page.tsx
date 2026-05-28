import { redirect } from "next/navigation";
import { WaypointManager } from "@/components/map/waypoint-manager";
import type { Waypoint } from "@/components/map/types";
import { Card } from "@/components/ui/card";
import { createClient, getUser } from "@/lib/supabase/server";

export default async function OnboardingMapPage() {
  const {
    data: { user },
  } = await getUser();

  if (!user) redirect("/");

  const supabase = await createClient();
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("onboarding_complete")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError) {
    console.error("Failed to load profile for onboarding", profileError.message);
    return (
      <main className="mx-auto w-full max-w-3xl space-y-4 px-4 py-8">
        <Card>
          <h1 className="text-xl font-semibold text-slate-900">We couldn&apos;t load your profile</h1>
          <p className="mt-1 text-sm text-slate-600">
            An error occurred while loading your onboarding data. Please go back to the landing page
            and try signing in again.
          </p>
        </Card>
      </main>
    );
  }

  if (profile?.onboarding_complete) redirect("/dashboard");

  const { data: waypoints, error: waypointsError } = await supabase
    .from("waypoints")
    .select("id, label, address, lat, lng, place_type, priority")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true });

  if (waypointsError) {
    console.error("Failed to load waypoints for onboarding", waypointsError.message);
  }

  const initialWaypoints = (waypoints ?? []) as Waypoint[];

  return (
    <main className="mx-auto w-full max-w-7xl space-y-4 px-4 py-6">
      <Card>
        <h1 className="text-2xl font-semibold text-slate-900">Step 1: Add your waypoints</h1>
        <p className="mt-1 text-sm text-slate-600">
          Pin places that matter to your daily routine. We use these to score property proximity.
        </p>
      </Card>
      <WaypointManager initialWaypoints={initialWaypoints} />
    </main>
  );
}
