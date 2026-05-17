import type { CategoryAmenityResult, NearbyAmenity, ProcessedFactor, TravelMode } from "../types/amenity";

const OVERPASS_ENDPOINT = "https://overpass-api.de/api/interpreter";
const OSRM_BASE_URL = "https://router.project-osrm.org/route/v1";
const MAX_AMENITIES_PER_CATEGORY = 3;
const BETWEEN_CATEGORY_DELAY_MS = 1000;

interface OverpassElement {
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string | undefined>;
}

interface OverpassResponse {
  elements?: OverpassElement[];
}

interface OsrmResponse {
  routes?: Array<{
    distance: number;
    duration: number;
  }>;
}

interface AmenityPoint {
  name: string;
  lat: number;
  lng: number;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function haversineDistanceMeters(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number,
): number {
  const earthRadiusM = 6_371_000;
  const toRadians = (value: number) => (value * Math.PI) / 180;
  const dLat = toRadians(toLat - fromLat);
  const dLng = toRadians(toLng - fromLng);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(fromLat)) * Math.cos(toRadians(toLat)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return earthRadiusM * c;
}

function buildTagFilter(tag: ProcessedFactor["osm_tags"][number], radius: number, lat: number, lng: number): string {
  const escapedKey = tag.key.replace(/"/g, '\\"');
  const escapedValue = tag.value.replace(/"/g, '\\"');
  return `nwr["${escapedKey}"="${escapedValue}"](around:${radius},${lat},${lng});`;
}

export function buildOverpassQuery(lat: number, lng: number, factor: ProcessedFactor): string {
  const radius = factor.search_radius_m;
  const tagFilters = factor.osm_tags
    .filter((tag) => tag.key.trim() && tag.value.trim())
    .map((tag) => buildTagFilter(tag, radius, lat, lng))
    .join("\n");

  return `
[out:json][timeout:10];
(
${tagFilters}
);
out center body;
`.trim();
}

export async function queryOverpass(query: string): Promise<AmenityPoint[]> {
  const response = await fetch(OVERPASS_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=UTF-8" },
    body: query,
  });

  if (!response.ok) {
    throw new Error(`Overpass request failed (${response.status})`);
  }

  const payload = (await response.json()) as OverpassResponse;
  const elements = payload.elements ?? [];
  const seen = new Set<string>();
  const amenities: AmenityPoint[] = [];

  for (const element of elements) {
    const rawLat = element.center?.lat ?? element.lat;
    const rawLng = element.center?.lon ?? element.lon;
    if (!Number.isFinite(rawLat) || !Number.isFinite(rawLng)) {
      continue;
    }
    const lat = rawLat as number;
    const lng = rawLng as number;

    const tags = element.tags ?? {};
    const key = `${element.id}:${lat}:${lng}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);

    amenities.push({
      name: tags.name?.trim() || "Unnamed amenity",
      lat,
      lng,
    });
  }

  return amenities;
}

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

export async function fetchAmenitiesForFactor(
  listingLat: number,
  listingLng: number,
  factor: ProcessedFactor,
): Promise<CategoryAmenityResult> {
  const overpassQuery = buildOverpassQuery(listingLat, listingLng, factor);
  const points = await queryOverpass(overpassQuery);

  const nearest = points
    .map((point) => ({
      ...point,
      straightLineDistanceM: haversineDistanceMeters(listingLat, listingLng, point.lat, point.lng),
    }))
    .sort((a, b) => a.straightLineDistanceM - b.straightLineDistanceM)
    .slice(0, MAX_AMENITIES_PER_CATEGORY);

  const amenities: NearbyAmenity[] = await Promise.all(
    nearest.map(async (point, index) => {
      const [driving, foot, bicycle] = await Promise.all([
        queryOSRM(listingLat, listingLng, point.lat, point.lng, "driving"),
        queryOSRM(listingLat, listingLng, point.lat, point.lng, "foot"),
        queryOSRM(listingLat, listingLng, point.lat, point.lng, "bicycle"),
      ]);

      return {
        name: point.name === "Unnamed amenity" ? `Unnamed ${categoryLabel(factor.category)} ${index + 1}` : point.name,
        lat: point.lat,
        lng: point.lng,
        straightLineDistanceM: point.straightLineDistanceM,
        travelTimes: {
          driving,
          foot,
          bicycle,
        },
      };
    }),
  );

  return {
    category: factor.category,
    label: categoryLabel(factor.category),
    importance: factor.importance,
    searchRadiusM: factor.search_radius_m,
    amenities,
  };
}

export async function fetchAllAmenities(
  listingLat: number,
  listingLng: number,
  factors: ProcessedFactor[],
  onCategoryProgress?: (event: {
    category: string;
    status: "loading" | "done" | "error";
    error?: string;
  }) => void,
): Promise<CategoryAmenityResult[]> {
  const results: CategoryAmenityResult[] = [];

  for (const factor of factors) {
    onCategoryProgress?.({ category: factor.category, status: "loading" });
    try {
      const result = await fetchAmenitiesForFactor(listingLat, listingLng, factor);
      results.push(result);
      onCategoryProgress?.({ category: factor.category, status: "done" });
    } catch (error) {
      onCategoryProgress?.({
        category: factor.category,
        status: "error",
        error: error instanceof Error ? error.message : "Unknown category error",
      });
      results.push({
        category: factor.category,
        label: categoryLabel(factor.category),
        importance: factor.importance,
        searchRadiusM: factor.search_radius_m,
        amenities: [],
      });
    }
    if (factor !== factors.at(-1)) {
      await sleep(BETWEEN_CATEGORY_DELAY_MS);
    }
  }

  return results;
}
