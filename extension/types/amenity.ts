export interface OsmTag {
  key: string;
  value: string;
}

export interface ProcessedFactor {
  category: string;
  importance: "critical" | "high" | "medium" | "low";
  notes: string;
  osm_tags: OsmTag[];
  search_radius_m: number;
}

export interface ProfilePayload {
  processed_factors: ProcessedFactor[] | null;
  onboarding_complete: boolean;
}

export interface NearbyAmenity {
  name: string;
  lat: number;
  lng: number;
  straightLineDistanceM: number;
  travelTimes: {
    driving: { distanceM: number; durationS: number } | null;
    foot: { distanceM: number; durationS: number } | null;
    bicycle: { distanceM: number; durationS: number } | null;
  };
}

export interface WorkerNearbyAmenity {
  name: string;
  lat: number;
  lng: number;
  straightLineDistanceM: number;
}

export interface WorkerCategoryAmenityResult {
  category: string;
  label: string;
  importance: "critical" | "high" | "medium" | "low";
  searchRadiusM: number;
  status: "success" | "error";
  amenities: WorkerNearbyAmenity[];
  error?: string;
}

export interface CategoryAmenityResult {
  category: string;
  label: string;
  importance: "critical" | "high" | "medium" | "low";
  searchRadiusM: number;
  status: "success" | "error";
  amenities: NearbyAmenity[];
  error?: string;
}

export type TravelMode = "driving" | "foot" | "bicycle";
