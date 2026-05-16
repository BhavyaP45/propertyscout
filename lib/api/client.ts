import type { Database } from "@/types/database.types";

type Waypoint = Database["public"]["Tables"]["waypoints"]["Row"];
type WaypointInsert = Database["public"]["Tables"]["waypoints"]["Insert"];
type WaypointUpdate = Database["public"]["Tables"]["waypoints"]["Update"];

async function parseJson<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const body = await response
      .json()
      .catch(() => ({ error: "Request failed", message: "Request failed" }));
    throw new Error(body.message ?? body.error ?? "Request failed");
  }
  return response.json() as Promise<T>;
}

export const apiClient = {
  listWaypoints: async () => {
    const response = await fetch("/api/waypoints");
    return parseJson<Waypoint[]>(response);
  },
  createWaypoint: async (payload: Omit<WaypointInsert, "user_id">) => {
    const response = await fetch("/api/waypoints", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    return parseJson<Waypoint>(response);
  },
  updateWaypoint: async (id: string, payload: WaypointUpdate) => {
    const response = await fetch(`/api/waypoints/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    return parseJson<Waypoint>(response);
  },
  deleteWaypoint: async (id: string) => {
    const response = await fetch(`/api/waypoints/${id}`, { method: "DELETE" });
    if (!response.ok) {
      const body = await response.json().catch(() => ({ error: "Request failed" }));
      throw new Error(body.error ?? "Request failed");
    }
  },
  updatePreferences: async (payload: { raw_preference_text: string; preference_tags: string[] }) => {
    const response = await fetch("/api/profile/preferences", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    return parseJson<{ success: true; processed_factors: unknown }>(response);
  },
};
