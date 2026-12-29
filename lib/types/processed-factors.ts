export const FACTOR_CATEGORIES = [
  "schools",
  "higher_education",
  "childcare",
  "libraries",
  "hospital",
  "clinic",
  "pharmacy",
  "dentist",
  "supermarket",
  "restaurant",
  "fast_food",
  "pub_bar",
  "nightlife",
  "park",
  "playground",
  "dog_park",
  "fitness",
  "swimming",
  "sports_pitch",
  "bus_stop",
  "train_station",
  "cycling",
  "place_of_worship",
  "bank_atm",
  "post_office",
  "fuel",
  "parking",
  "ev_charging",
  "community_centre",
] as const;

export type FactorCategory = (typeof FACTOR_CATEGORIES)[number];

export type FactorImportance = "critical" | "high" | "medium" | "low";

export type FactorDirection = "near" | "avoid";

export interface OsmTag {
  key: string;
  value: string;
}

export interface ProcessedFactor {
  category: FactorCategory;
  importance: FactorImportance;
  /** Missing on profiles saved before this field existed; treat as "near". */
  direction?: FactorDirection;
  notes: string;
  osm_tags: OsmTag[];
  search_radius_m: number;
}

export interface ClaudeProcessedFactor {
  category: FactorCategory;
  importance: FactorImportance;
  direction: FactorDirection;
  notes: string;
}
