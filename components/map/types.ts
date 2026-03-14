import type { Database } from "@/types/database.types";

export type Waypoint = Database["public"]["Tables"]["waypoints"]["Row"];
export type PlaceType = Waypoint["place_type"];
export type LocalWaypoint = {
  id: string;
  label: string;
  address: string;
  lat: number;
  lng: number;
  place_type: PlaceType;
  priority: number;
};

export const PLACE_TYPE_OPTIONS: { label: string; value: PlaceType }[] = [
  { label: "Work", value: "work" },
  { label: "School", value: "school" },
  { label: "Medical", value: "medical" },
  { label: "Family / Social", value: "family" },
  { label: "Other", value: "other" },
];
