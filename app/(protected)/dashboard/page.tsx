import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AccountActions } from "@/components/dashboard/account-actions";
import { PreferencesSummary } from "@/components/dashboard/preferences-summary";
import { WaypointSummary } from "@/components/dashboard/waypoint-summary";
import type { Waypoint } from "@/components/map/types";
import { Card } from "@/components/ui/card";
import { createClient, getUser } from "@/lib/supabase/server";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const {
    data: { user },
  } = await getUser();

  if (!user) redirect("/");

  const supabase = await createClient();
  const [{ data: profile, error: profileError }, { data: waypoints, error: waypointsError }] =
    await Promise.all([
      supabase
        .from("profiles")
        .select(
          "full_name, email, avatar_url, raw_preference_text, preference_tags, processed_factors, onboarding_complete",
        )
        .eq("id", user.id)
        .maybeSingle(),
      supabase
        .from("waypoints")
        .select("id, label, address, lat, lng, place_type, priority")
        .eq("user_id", user.id)
        .order("created_at", { ascending: true }),
    ]);

  if (profileError || !profile) {
    console.error("Failed to load profile for dashboard", profileError?.message);
    await supabase.auth.signOut();
    redirect("/");
  }

  if (!profile.onboarding_complete) redirect("/onboarding/map");

  if (waypointsError) {
    console.error("Failed to load waypoints for dashboard", waypointsError.message);
  }

  const userWaypoints = (waypoints ?? []) as Waypoint[];
  const resolvedSearchParams = searchParams ? await searchParams : undefined;
  const waypointSaveSuccess = resolvedSearchParams?.waypointsSaved === "1";

  return (
    <main className="mx-auto w-full max-w-6xl space-y-6 px-4 py-8">
      {waypointSaveSuccess ? (
        <Card className="border-emerald-200 bg-emerald-50 text-emerald-900">
          <p className="text-sm font-medium">Waypoints updated successfully.</p>
        </Card>
      ) : null}
      <Card className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          {profile.avatar_url ? (
            <Image
              src={profile.avatar_url}
              alt="Profile avatar"
              width={56}
              height={56}
              className="rounded-full"
            />
          ) : (
            <div className="h-14 w-14 rounded-full bg-slate-200" />
          )}
          <div>
            <h1 className="text-xl font-semibold text-slate-900">{profile.full_name ?? "Property Scout user"}</h1>
            <p className="text-sm text-slate-600">{profile.email ?? user.email}</p>
          </div>
        </div>
        <AccountActions />
      </Card>

      <Card className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">Waypoints</h2>
          <Link
            href="/dashboard/waypoints"
            className="text-sm font-medium text-blue-700 hover:text-blue-800"
          >
            Open map editor
          </Link>
        </div>
        {waypointsError ? (
          <p className="text-sm text-rose-600">Your waypoints couldn&apos;t be loaded. Refresh to try again.</p>
        ) : (
          <WaypointSummary initialWaypoints={userWaypoints} />
        )}
      </Card>

      <Card className="space-y-3">
        <h2 className="text-lg font-semibold text-slate-900">Preferences</h2>
        <PreferencesSummary
          rawPreferenceText={profile.raw_preference_text}
          preferenceTags={profile.preference_tags}
        />
      </Card>
    </main>
  );
}
