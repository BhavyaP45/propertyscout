export interface ScoreRequest {
  address: string;
  lat: number;
  lng: number;
  mlsNumber: string | null;
  description: string | null;
  propertyType: string | null;
}

export interface WaypointScoreDetail {
  label: string;
  placeType: string;
  priority: number;
  drivingDurationS: number | null;
  drivingDistanceM: number | null;
  commuteScore: number;
  effectiveWeight: number;
}

export interface CategoryScoreDetail {
  category: string;
  label: string;
  importance: string;
  direction?: "near" | "avoid";
  importanceWeight: number;
  searchRadiusM: number;
  expectedCount: number;
  foundCount: number;
  categoryScore: number;
  status: "success" | "error";
  topAmenities: Array<{
    name: string;
    straightLineDistanceM: number;
  }>;
  error?: string;
}

export interface ScoreResponse {
  score: number;
  waypointProximity: {
    score: number;
    waypoints: WaypointScoreDetail[];
  };
  amenities: {
    score: number;
    categories: CategoryScoreDetail[];
  };
  /** ISO date of the amenity data when live map servers failed and saved data was used. */
  amenitiesStaleSince?: string;
}
