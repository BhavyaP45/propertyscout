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

export interface ScoreResult {
  score: number;
  waypointProximity: {
    score: number;
    waypoints: WaypointScoreDetail[];
  };
  amenities: {
    score: number;
    categories: CategoryScoreDetail[];
  };
  strengths: string[];
  weaknesses: string[];
  summary: string;
}
