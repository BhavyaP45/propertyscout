import type { CategoryScoreDetail, ScoreResponse, WaypointScoreDetail } from "./types";

export const PLACE_TYPE_MULTIPLIER: Record<string, number> = {
  work: 1.3,
  school: 1.2,
  medical: 1.0,
  family: 0.9,
  other: 0.8,
};

export const IMPORTANCE_WEIGHTS: Record<string, number> = {
  critical: 1.0,
  high: 0.7,
  medium: 0.4,
  low: 0.2,
};

export const EXPECTED_COUNTS: Record<string, number> = {
  schools: 2,
  higher_education: 1,
  childcare: 2,
  libraries: 1,
  hospital: 1,
  clinic: 1,
  pharmacy: 2,
  dentist: 1,
  supermarket: 2,
  restaurant: 3,
  fast_food: 2,
  pub_bar: 2,
  nightlife: 1,
  park: 2,
  playground: 2,
  dog_park: 1,
  fitness: 1,
  swimming: 1,
  sports_pitch: 1,
  bus_stop: 3,
  train_station: 1,
  cycling: 1,
  place_of_worship: 1,
  bank_atm: 1,
  post_office: 1,
  fuel: 1,
  parking: 2,
  ev_charging: 1,
  community_centre: 1,
};

function lookup(table: Record<string, number>, key: string, what: string): number {
  const value = table[key];
  if (value === undefined) throw new Error(`Unknown ${what}: ${key}`);
  return value;
}

export function commuteScore(durationS: number): number {
  const durationMin = durationS / 60;
  if (durationMin <= 15) {
    return 1.0 - (durationMin / 15) * 0.2;
  }
  if (durationMin <= 45) {
    return 0.8 - ((durationMin - 15) / 30) * 0.5;
  }
  if (durationMin <= 90) {
    return 0.3 - ((durationMin - 45) / 45) * 0.3;
  }
  return 0;
}

export interface WaypointWithRoute {
  label: string;
  placeType: string;
  priority: number;
  drivingDurationS: number | null;
  drivingDistanceM: number | null;
}

export function calculateWaypointProximityScore(waypoints: WaypointWithRoute[]): {
  score: number;
  waypoints: WaypointScoreDetail[];
} {
  if (waypoints.length === 0) {
    return { score: 25, waypoints: [] };
  }

  let weightedSum = 0;
  let totalWeight = 0;
  const details: WaypointScoreDetail[] = [];

  for (const wp of waypoints) {
    const multiplier = lookup(PLACE_TYPE_MULTIPLIER, wp.placeType, "place type");
    const effectiveWeight = wp.priority * multiplier;

    if (wp.drivingDurationS === null) {
      // Count unreachable waypoints as 0 in the weighted average (not excluded).
      // This ensures the score is stable regardless of OSRM availability.
      totalWeight += effectiveWeight;
      details.push({
        label: wp.label,
        placeType: wp.placeType,
        priority: wp.priority,
        drivingDurationS: null,
        drivingDistanceM: null,
        commuteScore: 0,
        effectiveWeight,
      });
      continue;
    }

    const score = commuteScore(wp.drivingDurationS);
    weightedSum += score * effectiveWeight;
    totalWeight += effectiveWeight;

    details.push({
      label: wp.label,
      placeType: wp.placeType,
      priority: wp.priority,
      drivingDurationS: wp.drivingDurationS,
      drivingDistanceM: wp.drivingDistanceM,
      commuteScore: score,
      effectiveWeight,
    });
  }

  const rawScore = totalWeight > 0 ? (weightedSum / totalWeight) * 50 : 25;
  return { score: rawScore, waypoints: details };
}

export function amenityCategoryScore(
  amenities: Array<{ straightLineDistanceM: number }>,
  searchRadiusM: number,
  expectedCount: number,
): number {
  if (amenities.length === 0) return 0;

  const MIN_PROXIMITY_SCORE = 0.2;
  const weightedCount = amenities.reduce((sum, a) => {
    const proximityRatio = 1 - a.straightLineDistanceM / searchRadiusM;
    const proximityScore = MIN_PROXIMITY_SCORE + proximityRatio * (1 - MIN_PROXIMITY_SCORE);
    return sum + Math.max(0, Math.min(1, proximityScore));
  }, 0);

  return Math.min(weightedCount / expectedCount, 1.0);
}

export interface AmenityResultForScoring {
  category: string;
  label: string;
  importance: string;
  direction?: "near" | "avoid";
  searchRadiusM: number;
  status: "success" | "error";
  amenities: Array<{ name: string; straightLineDistanceM: number }>;
  error?: string;
}

export function calculateAmenityScore(factors: AmenityResultForScoring[]): {
  score: number;
  categories: CategoryScoreDetail[];
} {
  if (factors.length === 0) {
    return { score: 25, categories: [] };
  }

  let weightedSum = 0;
  let totalWeight = 0;
  const details: CategoryScoreDetail[] = [];

  for (const factor of factors) {
    const importanceWeight = lookup(IMPORTANCE_WEIGHTS, factor.importance, "importance");
    const expectedCount = lookup(EXPECTED_COUNTS, factor.category, "category");

    if (factor.status === "error") {
      // Count errored categories as 0 in the weighted average (not excluded).
      // This ensures the score is deterministic regardless of Overpass mirror availability.
      totalWeight += importanceWeight;
      details.push({
        category: factor.category,
        label: factor.label,
        importance: factor.importance,
        direction: factor.direction,
        importanceWeight,
        searchRadiusM: factor.searchRadiusM,
        expectedCount,
        foundCount: 0,
        categoryScore: 0,
        status: "error",
        topAmenities: [],
        error: factor.error,
      });
      continue;
    }

    const proximityScore = amenityCategoryScore(factor.amenities, factor.searchRadiusM, expectedCount);
    const catScore = factor.direction === "avoid" ? 1 - proximityScore : proximityScore;
    weightedSum += catScore * importanceWeight;
    totalWeight += importanceWeight;

    const topAmenities = factor.amenities
      .sort((a, b) => a.straightLineDistanceM - b.straightLineDistanceM)
      .slice(0, 3)
      .map((a) => ({ name: a.name, straightLineDistanceM: a.straightLineDistanceM }));

    details.push({
      category: factor.category,
      label: factor.label,
      importance: factor.importance,
      direction: factor.direction,
      importanceWeight,
      searchRadiusM: factor.searchRadiusM,
      expectedCount,
      foundCount: factor.amenities.length,
      categoryScore: catScore,
      status: "success",
      topAmenities,
    });
  }

  const rawScore = totalWeight > 0 ? (weightedSum / totalWeight) * 50 : 25;
  return { score: rawScore, categories: details };
}

export function calculateTotalScore(
  waypointResult: { score: number; waypoints: WaypointScoreDetail[] },
  amenityResult: { score: number; categories: CategoryScoreDetail[] },
): ScoreResponse {
  const total = Math.round(Math.max(0, Math.min(100, waypointResult.score + amenityResult.score)));
  return {
    score: total,
    waypointProximity: {
      score: waypointResult.score,
      waypoints: waypointResult.waypoints,
    },
    amenities: {
      score: amenityResult.score,
      categories: amenityResult.categories,
    },
  };
}
