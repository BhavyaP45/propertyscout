import { redirect } from "next/navigation";
import { WaypointManager } from "@/components/map/waypoint-manager";
import type { Waypoint } from "@/components/map/types";
import { Card } from "@/components/ui/card";
import { createClient, getUser } from "@/lib/supabase/server";

export default async function DashboardWaypointsPage() {
  const {
    data: { user },
  } = await getUser();

  if (!user) redirect("/");

  const supabase = await createClient();
  const { data: waypoints, error: waypointsError } = await supabase
    .from("waypoints")
    .select("id, label, address, lat, lng, place_type, priority")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true });

  if (waypointsError) {
    console.error("Failed to load waypoints for dashboard editor", waypointsError.message);
  }

  const initialWaypoints = (waypoints ?? []) as Waypoint[];

  return (
    <main className="mx-auto w-full max-w-7xl space-y-4 px-4 py-6">
      <Card>
        <h1 className="text-2xl font-semibold text-slate-900">Edit waypoints</h1>
        <p className="mt-1 text-sm text-slate-600">
          Update your saved waypoints and keep your commute scoring accurate.
        </p>
      </Card>
      <WaypointManager initialWaypoints={initialWaypoints} mode="edit" onSuccess="/dashboard?waypointsSaved=1" />
    </main>
  );
}
