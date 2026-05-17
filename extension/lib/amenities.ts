import type { CategoryAmenityResult, NearbyAmenity, TravelMode, WorkerCategoryAmenityResult } from "../types/amenity";

const OSRM_BASE_URL = "https://router.project-osrm.org/route/v1";
const BETWEEN_CATEGORY_DELAY_MS = 1000;

interface OsrmResponse {
  routes?: Array<{
    distance: number;
    duration: number;
  }>;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function queryOSRM(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number,
  profile: TravelMode,
): Promise<{ distanceM: number; durationS: number } | null> {
  const coordinates = `${fromLng},${fromLat};${toLng},${toLat}`;
  const url = `${OSRM_BASE_URL}/${profile}/${coordinates}?overview=false`;
  const response = await fetch(url);

  if (!response.ok) {
    return null;
  }

  const payload = (await response.json()) as OsrmResponse;
  const route = payload.routes?.[0];
  if (!route || !Number.isFinite(route.distance) || !Number.isFinite(route.duration)) {
    return null;
  }

  return {
    distanceM: route.distance,
    durationS: route.duration,
  };
}

function categoryLabel(category: string): string {
  return category
    .split("_")
    .filter(Boolean)
    .map((part) => part[0]?.toUpperCase() + part.slice(1))
    .join(" ");
}

async function enrichCategoryWithTravelTimes(
  listingLat: number,
  listingLng: number,
  sourceCategory: WorkerCategoryAmenityResult,
): Promise<CategoryAmenityResult> {
  if (sourceCategory.status === "error") {
    return {
      category: sourceCategory.category,
      label: sourceCategory.label || categoryLabel(sourceCategory.category),
      importance: sourceCategory.importance,
      searchRadiusM: sourceCategory.searchRadiusM,
      status: "error",
      amenities: [],
      error: sourceCategory.error ?? "Category query failed",
    };
  }

  const amenities: NearbyAmenity[] = await Promise.all(
    sourceCategory.amenities.map(async (amenity, index) => {
      const [driving, foot, bicycle] = await Promise.all([
        queryOSRM(listingLat, listingLng, amenity.lat, amenity.lng, "driving"),
        queryOSRM(listingLat, listingLng, amenity.lat, amenity.lng, "foot"),
        queryOSRM(listingLat, listingLng, amenity.lat, amenity.lng, "bicycle"),
      ]);

      return {
        name:
          amenity.name === "Unnamed amenity"
            ? `Unnamed ${categoryLabel(sourceCategory.category)} ${index + 1}`
            : amenity.name,
        lat: amenity.lat,
        lng: amenity.lng,
        straightLineDistanceM: amenity.straightLineDistanceM,
        travelTimes: {
          driving,
          foot,
          bicycle,
        },
      };
    }),
  );

  return {
    category: sourceCategory.category,
    label: sourceCategory.label || categoryLabel(sourceCategory.category),
    importance: sourceCategory.importance,
    searchRadiusM: sourceCategory.searchRadiusM,
    status: "success",
    amenities,
  };
}

export async function enrichAmenitiesWithTravelTimes(
  listingLat: number,
  listingLng: number,
  sourceCategories: WorkerCategoryAmenityResult[],
  onCategoryProgress?: (event: {
    category: string;
    status: "loading" | "done" | "error";
    error?: string;
  }) => void,
): Promise<CategoryAmenityResult[]> {
  const results: CategoryAmenityResult[] = [];

  for (const sourceCategory of sourceCategories) {
    onCategoryProgress?.({ category: sourceCategory.category, status: "loading" });
    try {
      const result = await enrichCategoryWithTravelTimes(listingLat, listingLng, sourceCategory);
      results.push(result);
      onCategoryProgress?.({ category: sourceCategory.category, status: "done" });
    } catch (error) {
      onCategoryProgress?.({
        category: sourceCategory.category,
        status: "error",
        error: error instanceof Error ? error.message : "Unknown category error",
      });
      results.push({
        category: sourceCategory.category,
        label: sourceCategory.label || categoryLabel(sourceCategory.category),
        importance: sourceCategory.importance,
        searchRadiusM: sourceCategory.searchRadiusM,
        status: "error",
        amenities: [],
        error: error instanceof Error ? error.message : "Unknown category error",
      });
    }
    if (sourceCategory !== sourceCategories.at(-1)) {
      await sleep(BETWEEN_CATEGORY_DELAY_MS);
    }
  }

  return results;
}
