export interface Waypoint {
  id: string;
  label: string;
  address: string;
  lat: number;
  lng: number;
  place_type: "work" | "school" | "medical" | "family" | "other";
  priority: number;
}

export interface WaypointWithTravel extends Waypoint {
  straightLineDistanceM: number;
  driving: {
    distanceM: number;
    durationS: number;
  } | null;
}
