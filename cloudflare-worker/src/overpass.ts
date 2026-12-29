export interface OsmTag {
  key: string;
  value: string;
}

export interface ProcessedFactor {
  category: string;
  importance: "critical" | "high" | "medium" | "low";
  direction?: "near" | "avoid";
  notes: string;
  osm_tags: OsmTag[];
  search_radius_m: number;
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
  importance: ProcessedFactor["importance"];
  direction?: ProcessedFactor["direction"];
  searchRadiusM: number;
  status: "success" | "error";
  amenities: WorkerNearbyAmenity[];
  error?: string;
  /** ISO date of the saved data, set only when live map servers failed and an expired cache entry was used. */
  staleSince?: string;
}

interface OverpassElement {
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string | undefined>;
}

interface OverpassResponse {
  elements?: OverpassElement[];
  remark?: string;
}

interface CachedAmenityResults {
  freshUntil: number;
  results: WorkerCategoryAmenityResult[];
}

interface OverpassOptions {
  cache?: KVNamespace;
  endpoints?: string[];
  fetchImpl?: typeof fetch;
  now?: () => number;
  perMirrorTimeoutMs?: number;
  overallBudgetMs?: number;
}

type NameConfidence = "high-confidence" | "composed" | "weak-generic";

interface ParsedAmenity {
  id: number;
  name: string;
  nameConfidence: NameConfidence;
  lat: number;
  lng: number;
}

interface RankedAmenity extends ParsedAmenity {
  straightLineDistanceM: number;
}

export const OVERPASS_ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass.openstreetmap.fr/api/interpreter",
  "https://overpass.openstreetmap.ru/api/interpreter",
];

export const OVERPASS_TIMEOUT_MS = 7_000;
export const OVERPASS_BUDGET_MS = 15_000;
const MIRROR_COOLDOWN_MS = 5 * 60_000;
const CACHE_FRESH_TTL_S = 24 * 60 * 60;
const CACHE_STALE_TTL_S = 7 * 24 * 60 * 60;
const MAX_AMENITIES_PER_FACTOR = 3;
const OVERPASS_USER_AGENT = "PropertyScout/1.0 (property-scout-worker; contact@yourdomain.com)";
const mirrorCooldowns = new Map<string, number>();

export function isProcessedFactor(value: unknown): value is ProcessedFactor {
  if (!value || typeof value !== "object") {
    return false;
  }

  const factor = value as Record<string, unknown>;
  const hasBasicFields =
    typeof factor.category === "string" &&
    typeof factor.importance === "string" &&
    typeof factor.notes === "string" &&
    typeof factor.search_radius_m === "number" &&
    Array.isArray(factor.osm_tags);

  if (!hasBasicFields) {
    return false;
  }

  return (factor.osm_tags as unknown[]).every((tag) => {
    if (!tag || typeof tag !== "object") {
      return false;
    }
    const parsedTag = tag as Record<string, unknown>;
    return typeof parsedTag.key === "string" && typeof parsedTag.value === "string";
  });
}

export function validateListingCoordinates(lat: number, lng: number): string | null {
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    return `Invalid coordinates: lat=${lat}`;
  }
  if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
    return `Invalid coordinates: lng=${lng}`;
  }
  return null;
}

function validateFactorForQuery(factor: ProcessedFactor): string | null {
  if (!Number.isFinite(factor.search_radius_m) || factor.search_radius_m < 1 || factor.search_radius_m > 50_000) {
    return `Invalid radius: ${factor.search_radius_m}`;
  }
  if (!factor.osm_tags.some((tag) => tag.key.trim() && tag.value.trim())) {
    return "Invalid factor: no osm_tags";
  }
  return null;
}

function categoryLabel(category: string): string {
  return category
    .split("_")
    .filter(Boolean)
    .map((part) => part[0]?.toUpperCase() + part.slice(1))
    .join(" ");
}

function buildTagFilters(tag: OsmTag, radius: number, lat: number, lng: number): string[] {
  const escapedKey = tag.key.replace(/"/g, '\\"');
  const escapedValue = tag.value.replace(/"/g, '\\"');
  const selector = `["${escapedKey}"="${escapedValue}"](around:${radius},${lat},${lng});`;
  return [`node${selector}`, `way${selector}`, `relation${selector}`];
}

export function buildCombinedOverpassQuery(lat: number, lng: number, factors: ProcessedFactor[]): string {
  const filters = new Set<string>();
  for (const factor of factors) {
    for (const tag of factor.osm_tags) {
      if (!tag.key.trim() || !tag.value.trim()) {
        continue;
      }
      for (const filter of buildTagFilters(tag, factor.search_radius_m, lat, lng)) {
        filters.add(filter);
      }
    }
  }

  return `
[out:json][timeout:6];
(
${[...filters].join("\n")}
);
out center body;
`.trim();
}

function toRadians(value: number): number {
  return (value * Math.PI) / 180;
}

function haversineDistanceMeters(fromLat: number, fromLng: number, toLat: number, toLng: number): number {
  const earthRadiusM = 6_371_000;
  const dLat = toRadians(toLat - fromLat);
  const dLng = toRadians(toLng - fromLng);
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRadians(fromLat)) * Math.cos(toRadians(toLat)) * Math.sin(dLng / 2) ** 2;
  return earthRadiusM * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function capitalize(value: string): string {
  return value ? value.charAt(0).toUpperCase() + value.slice(1).replace(/_/g, " ") : value;
}

function capitalizeFirst(value: string): string {
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : value;
}

function buildDescriptor(
  tags: Record<string, string | undefined>,
  categoryLabelValue: string,
  categoryKey: string,
): string | null {
  switch (categoryKey) {
    case "parking":
    case "fuel":
    case "ev_charging": {
      const parts: string[] = [];
      const access = tags.access?.trim();
      const parkingType = tags.parking?.trim();
      if (access && access !== "yes") parts.push(capitalize(access));
      if (parkingType) parts.push(capitalize(parkingType));
      if (!parts.length) return null;
      parts.push(categoryLabelValue.toLowerCase());
      return capitalizeFirst(parts.join(" "));
    }
    case "park":
    case "playground":
    case "dog_park": {
      const surface = tags.surface?.trim();
      const leisure = tags.leisure?.trim();
      const baseLabel =
        leisure === "garden"
          ? "garden"
          : leisure === "nature_reserve"
            ? "nature reserve"
            : leisure === "playground"
              ? "playground"
              : leisure === "park"
                ? "park"
                : categoryLabelValue.toLowerCase();
      return capitalizeFirst([surface && surface !== "yes" ? capitalize(surface) : "", baseLabel].filter(Boolean).join(" "));
    }
    case "bus_stop":
    case "train_station": {
      const ref = tags.ref?.trim();
      const routeRef = tags.route_ref?.trim();
      const network = tags.network?.trim();
      let label = ref ? `${categoryLabelValue} #${ref}` : categoryLabelValue;
      if (routeRef) label += ` (Route ${routeRef})`;
      else if (network) label += ` (${network})`;
      return label;
    }
    case "fitness":
    case "swimming":
    case "sports_pitch": {
      const sport = tags.sport?.trim();
      return sport ? `${capitalizeFirst(sport.replace(/_/g, " "))} ${categoryLabelValue.toLowerCase()}` : categoryLabelValue;
    }
    case "place_of_worship": {
      const religion = tags.religion?.trim();
      const denomination = tags.denomination?.trim();
      if (denomination) return `${capitalizeFirst(denomination.replace(/_/g, " "))} church`;
      if (religion) return `${capitalizeFirst(religion)} place of worship`;
      return categoryLabelValue;
    }
    default:
      return categoryLabelValue;
  }
}

function composeDescriptiveLabel(
  tags: Record<string, string | undefined>,
  categoryLabelValue: string,
  categoryKey: string,
): string | null {
  const descriptor = buildDescriptor(tags, categoryLabelValue, categoryKey);
  const street = tags["addr:street"]?.trim();
  const houseNumber = tags["addr:housenumber"]?.trim();
  const locator = street ? (houseNumber ? `at ${houseNumber} ${street}` : `on ${street}`) : null;
  const suffix = tags.operator?.trim() ?? (tags.capacity?.trim() ? `${tags.capacity.trim()} spaces` : null);

  if (!descriptor && !locator && !suffix) return null;
  let result = descriptor ?? categoryLabelValue;
  if (locator) result += ` ${locator}`;
  if (suffix) result += ` (${suffix})`;
  return result;
}

function resolveAmenityName(
  tags: Record<string, string | undefined> | undefined,
  categoryLabelValue: string,
  categoryKey: string,
): { name: string; confidence: NameConfidence } {
  const fallback = `Unnamed ${categoryLabelValue}`;
  if (!tags) return { name: fallback, confidence: "weak-generic" };

  for (const key of ["name", "alt_name", "loc_name", "brand"] as const) {
    const value = tags[key]?.trim();
    if (value) return { name: value, confidence: "high-confidence" };
  }

  const composed = composeDescriptiveLabel(tags, categoryLabelValue, categoryKey);
  if (!composed) return { name: fallback, confidence: "weak-generic" };
  const normalized = composed.trim().toLowerCase();
  const categoryNormalized = categoryLabelValue.trim().toLowerCase();
  const weak =
    !normalized ||
    normalized === categoryNormalized ||
    normalized === `unnamed ${categoryNormalized}` ||
    ["park", "garden", "playground", "nature reserve"].includes(normalized);
  return { name: composed, confidence: weak ? "weak-generic" : "composed" };
}

function disambiguateAmenityNames(amenities: RankedAmenity[]): { amenities: WorkerNearbyAmenity[]; changedCount: number } {
  const nameCounts = new Map<string, number>();
  for (const amenity of amenities) {
    const key = amenity.name.trim().toLowerCase();
    nameCounts.set(key, (nameCounts.get(key) ?? 0) + 1);
  }

  let changedCount = 0;
  const seenResolvedNames = new Set<string>();
  const resolved = amenities.map((amenity) => {
    const nameKey = amenity.name.trim().toLowerCase();
    const isDuplicate = (nameCounts.get(nameKey) ?? 0) > 1;
    const isWeak = amenity.nameConfidence === "weak-generic";
    let resolvedName = amenity.name;

    if (isDuplicate || isWeak) {
      const idSuffix = String(amenity.id).slice(-4);
      if (isDuplicate) {
        const distance = Math.round(amenity.straightLineDistanceM);
        resolvedName = `[${distance}m] ${amenity.name}`;
        if (seenResolvedNames.has(resolvedName.trim().toLowerCase())) {
          resolvedName = `[#${idSuffix} ${distance}m] ${amenity.name}`;
        }
      } else {
        resolvedName = `[#${idSuffix}] ${amenity.name}`;
      }
    }

    seenResolvedNames.add(resolvedName.trim().toLowerCase());
    if (resolvedName !== amenity.name) changedCount += 1;
    return {
      name: resolvedName,
      lat: amenity.lat,
      lng: amenity.lng,
      straightLineDistanceM: amenity.straightLineDistanceM,
    };
  });
  return { amenities: resolved, changedCount };
}

function elementMatchesFactor(element: OverpassElement, factor: ProcessedFactor): boolean {
  return factor.osm_tags.some((tag) => element.tags?.[tag.key] === tag.value);
}

export function classifyElementsForFactor(
  elements: OverpassElement[],
  listingLat: number,
  listingLng: number,
  factor: ProcessedFactor,
): WorkerNearbyAmenity[] {
  const label = categoryLabel(factor.category);
  const seen = new Set<string>();
  const ranked: RankedAmenity[] = [];

  for (const element of elements) {
    if (!elementMatchesFactor(element, factor)) continue;
    const rawLat = element.center?.lat ?? element.lat;
    const rawLng = element.center?.lon ?? element.lon;
    if (!Number.isFinite(rawLat) || !Number.isFinite(rawLng)) continue;
    const lat = rawLat as number;
    const lng = rawLng as number;
    const distance = haversineDistanceMeters(listingLat, listingLng, lat, lng);
    if (distance > factor.search_radius_m) continue;
    const key = `${element.id}:${lat}:${lng}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const { name, confidence } = resolveAmenityName(element.tags, label, factor.category);
    ranked.push({ id: element.id, name, nameConfidence: confidence, lat, lng, straightLineDistanceM: distance });
  }

  ranked.sort((a, b) => a.straightLineDistanceM - b.straightLineDistanceM);
  return disambiguateAmenityNames(ranked.slice(0, MAX_AMENITIES_PER_FACTOR)).amenities;
}

function orderedEndpoints(endpoints: string[], now: number): string[] {
  return [...endpoints].sort((a, b) => {
    const aCooling = (mirrorCooldowns.get(a) ?? 0) > now ? 1 : 0;
    const bCooling = (mirrorCooldowns.get(b) ?? 0) > now ? 1 : 0;
    return aCooling - bCooling;
  });
}

async function readErrorSnippet(response: Response): Promise<string> {
  const body = await response.text().catch(() => "");
  return body.replace(/\s+/g, " ").trim().slice(0, 240);
}

export async function queryOverpass(
  query: string,
  options: OverpassOptions = {},
): Promise<{ elements: OverpassElement[]; endpoint: string; attempts: number }> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const now = options.now ?? Date.now;
  const endpoints = orderedEndpoints(options.endpoints ?? OVERPASS_ENDPOINTS, now());
  const perMirrorTimeoutMs = options.perMirrorTimeoutMs ?? OVERPASS_TIMEOUT_MS;
  const overallBudgetMs = options.overallBudgetMs ?? OVERPASS_BUDGET_MS;
  const deadline = now() + overallBudgetMs;
  const errors: string[] = [];
  let attempts = 0;

  for (const endpoint of endpoints) {
    const remainingMs = deadline - now();
    if (remainingMs <= 0) break;
    attempts += 1;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), Math.min(perMirrorTimeoutMs, remainingMs));
    try {
      const response = await fetchImpl(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
          Accept: "application/json",
          "User-Agent": OVERPASS_USER_AGENT,
        },
        body: new URLSearchParams({ data: query }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const status = response.status;
        if ([403, 406, 429, 504].includes(status)) {
          mirrorCooldowns.set(endpoint, now() + MIRROR_COOLDOWN_MS);
          errors.push(`${endpoint}: ${status}`);
          continue;
        }
        const snippet = await readErrorSnippet(response);
        errors.push(`${endpoint}: ${status}${snippet ? ` ${snippet}` : ""}`);
        continue;
      }

      const payload = (await response.json()) as OverpassResponse;
      // Overpass answers 200 with partial results and a remark when it runs out of time or memory.
      if (!Array.isArray(payload.elements) || payload.remark?.includes("error")) {
        errors.push(`${endpoint}: incomplete answer${payload.remark ? ` (${payload.remark.slice(0, 120)})` : ""}`);
        continue;
      }
      mirrorCooldowns.delete(endpoint);
      return { elements: payload.elements, endpoint, attempts };
    } catch (error) {
      const message = error instanceof Error && error.name === "AbortError" ? "timeout" : "network error";
      mirrorCooldowns.set(endpoint, now() + MIRROR_COOLDOWN_MS);
      errors.push(`${endpoint}: ${message}`);
    } finally {
      clearTimeout(timeoutId);
    }
  }

  throw new Error(`Overpass budget exhausted after ${attempts} attempts (${errors.join(", ")})`);
}

function canonicalFactors(factors: ProcessedFactor[]): string {
  return JSON.stringify(
    factors
      .map((factor) => ({
        category: factor.category,
        importance: factor.importance,
        direction: factor.direction,
        radius: factor.search_radius_m,
        tags: factor.osm_tags
          .map((tag) => ({ key: tag.key.trim(), value: tag.value.trim() }))
          .sort((a, b) => `${a.key}=${a.value}`.localeCompare(`${b.key}=${b.value}`)),
      }))
      .sort((a, b) => a.category.localeCompare(b.category)),
  );
}

async function amenityCacheKey(lat: number, lng: number, factors: ProcessedFactor[]): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonicalFactors(factors)));
  const hash = [...new Uint8Array(digest)]
    .slice(0, 12)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  return `amenities:v1:${lat.toFixed(3)}:${lng.toFixed(3)}:${hash}`;
}

function errorResult(factor: ProcessedFactor, error: string): WorkerCategoryAmenityResult {
  return {
    category: factor.category,
    label: categoryLabel(factor.category),
    importance: factor.importance,
    direction: factor.direction,
    searchRadiusM: factor.search_radius_m,
    status: "error",
    amenities: [],
    error,
  };
}

export async function fetchAmenitiesForFactors(
  listingLat: number,
  listingLng: number,
  factors: ProcessedFactor[],
  options: OverpassOptions = {},
): Promise<WorkerCategoryAmenityResult[]> {
  const startedAt = Date.now();
  const coordinateError = validateListingCoordinates(listingLat, listingLng);
  if (coordinateError) return factors.map((factor) => errorResult(factor, coordinateError));

  const validFactors: ProcessedFactor[] = [];
  const invalidByCategory = new Map<string, string>();
  for (const factor of factors) {
    const error = validateFactorForQuery(factor);
    if (error) invalidByCategory.set(factor.category, error);
    else validFactors.push(factor);
  }
  if (!validFactors.length) {
    return factors.map((factor) => errorResult(factor, invalidByCategory.get(factor.category) ?? "Invalid factor"));
  }

  const cacheKey = options.cache ? await amenityCacheKey(listingLat, listingLng, validFactors) : null;
  let cached: CachedAmenityResults | null | undefined = null;
  try {
    cached = cacheKey ? await options.cache?.get<CachedAmenityResults>(cacheKey, "json") : null;
  } catch (error) {
    console.error("[amenities] cache read failed, asking the map servers instead", error);
  }
  if (cached && cached.freshUntil > Date.now()) {
    console.log(`[amenities] cache=hit factors=${validFactors.length} elapsed=${Date.now() - startedAt}ms`);
    return factors.map(
      (factor) =>
        invalidByCategory.has(factor.category)
          ? errorResult(factor, invalidByCategory.get(factor.category) as string)
          : cached.results.find((result) => result.category === factor.category) ??
            errorResult(factor, "Cached category missing"),
    );
  }

  const query = buildCombinedOverpassQuery(listingLat, listingLng, validFactors);
  try {
    const { elements, endpoint, attempts } = await queryOverpass(query, options);
    const results = validFactors.map((factor) => ({
      category: factor.category,
      label: categoryLabel(factor.category),
      importance: factor.importance,
      direction: factor.direction,
      searchRadiusM: factor.search_radius_m,
      status: "success" as const,
      amenities: classifyElementsForFactor(elements, listingLat, listingLng, factor),
    }));

    if (cacheKey && options.cache) {
      const envelope: CachedAmenityResults = {
        freshUntil: Date.now() + CACHE_FRESH_TTL_S * 1000,
        results,
      };
      try {
        await options.cache.put(cacheKey, JSON.stringify(envelope), { expirationTtl: CACHE_STALE_TTL_S });
      } catch (error) {
        console.error("[amenities] cache write failed, results are still used", error);
      }
    }
    console.log(
      `[amenities] cache=miss factors=${validFactors.length} endpoint=${endpoint} attempts=${attempts} elements=${elements.length} elapsed=${Date.now() - startedAt}ms`,
    );
    return factors.map((factor) =>
      invalidByCategory.has(factor.category)
        ? errorResult(factor, invalidByCategory.get(factor.category) as string)
        : results.find((result) => result.category === factor.category) ?? errorResult(factor, "Category missing"),
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Overpass query failed";
    if (cached) {
      const staleSince = new Date(cached.freshUntil - CACHE_FRESH_TTL_S * 1000).toISOString();
      const stale = cached.results.map((result) => ({ ...result, staleSince }));
      console.warn(`[amenities] cache=stale-fallback factors=${validFactors.length} error="${message}"`);
      return factors.map(
        (factor) =>
          invalidByCategory.has(factor.category)
            ? errorResult(factor, invalidByCategory.get(factor.category) as string)
            : stale.find((result) => result.category === factor.category) ??
              errorResult(factor, "Cached category missing"),
      );
    }
    console.error(`[amenities] cache=miss factors=${validFactors.length} result=failed error="${message}"`);
    return factors.map((factor) =>
      invalidByCategory.has(factor.category)
        ? errorResult(factor, invalidByCategory.get(factor.category) as string)
        : errorResult(factor, message),
    );
  }
}
