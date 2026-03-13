import type { Database } from "@/types/database.types";

export type Waypoint = Database["public"]["Tables"]["waypoints"]["Row"];
export type PlaceType = Waypoint["place_type"];

export const PLACE_TYPE_OPTIONS: { label: string; value: PlaceType }[] = [
  { label: "Work", value: "work" },
  { label: "School", value: "school" },
  { label: "Medical", value: "medical" },
  { label: "Family / Social", value: "family" },
  { label: "Other", value: "other" },
];
