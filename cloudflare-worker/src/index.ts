export interface Env {
  APP_ENV: string;
  SUPABASE_URL: string;
  SUPABASE_PUBLISHABLE_KEY?: string;
  SUPABASE_ANON_KEY?: string;
  SUPABASE_SECRET_KEY?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
}

interface SupabaseUser {
  id: string;
}

interface ProfileRow {
  processed_factors: unknown[] | null;
  onboarding_complete: boolean;
}

interface OsmTag {
  key: string;
  value: string;
}

interface ProcessedFactor {
  category: string;
  importance: "critical" | "high" | "medium" | "low";
  notes: string;
  osm_tags: OsmTag[];
  search_radius_m: number;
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
}

interface WorkerNearbyAmenity {
  name: string;
  lat: number;
  lng: number;
  straightLineDistanceM: number;
}

interface WorkerCategoryAmenityResult {
  category: string;
  label: string;
  importance: ProcessedFactor["importance"];
  searchRadiusM: number;
  status: "success" | "error";
  amenities: WorkerNearbyAmenity[];
  error?: string;
}

const OVERPASS_ENDPOINTS = [
  "https://overpass.openstreetmap.fr/api/interpreter",
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass.openstreetmap.ru/api/interpreter",
];
const OVERPASS_TIMEOUT_MS = 15_000;
const BETWEEN_FACTOR_DELAY_MS = 1000;
const MAX_AMENITIES_PER_FACTOR = 3;
const OVERPASS_USER_AGENT = "PropertyScout/1.0 (property-scout-worker; contact@yourdomain.com)";

function jsonError(message: string, status = 400): Response {
  return Response.json({ error: message }, { status });
}

function getSupabasePublishableKey(env: Env): string | null {
  const publishable = env.SUPABASE_PUBLISHABLE_KEY?.trim();
  if (publishable) {
    return publishable;
  }

  // Backward compatibility while migrating older local setups.
  const anon = env.SUPABASE_ANON_KEY?.trim();
  return anon || null;
}

function getSupabaseAdminKey(env: Env): string | null {
  const secretKey = env.SUPABASE_SECRET_KEY?.trim();
  if (secretKey) {
    return secretKey;
  }

  // Backward compatibility for legacy projects.
  const serviceRole = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  return serviceRole || null;
}

async function validateJwtAndGetUser(token: string, env: Env): Promise<SupabaseUser | null> {
  const publishableKey = getSupabasePublishableKey(env);
  if (!publishableKey) {
    return null;
  }

  const response = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
    headers: {
      Authorization: `Bearer ${token}`,
      apikey: publishableKey,
    },
  });

  if (!response.ok) {
    return null;
  }

  const user = (await response.json()) as SupabaseUser;
  return typeof user?.id === "string" ? user : null;
}

async function getProfileForUser(userId: string, env: Env): Promise<ProfileRow | null> {
  const adminKey = getSupabaseAdminKey(env);
  if (!adminKey) {
    throw new Error("Missing Supabase admin key");
  }

  const query = new URLSearchParams({
    select: "processed_factors,onboarding_complete",
    id: `eq.${userId}`,
    limit: "1",
  });
  const response = await fetch(`${env.SUPABASE_URL}/rest/v1/profiles?${query.toString()}`, {
    headers: {
      Authorization: `Bearer ${adminKey}`,
      apikey: adminKey,
    },
  });

  if (!response.ok) {
    throw new Error(`Profile query failed (${response.status})`);
  }

  const rows = (await response.json()) as ProfileRow[];
  return rows[0] ?? null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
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
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return earthRadiusM * c;
}

function categoryLabel(category: string): string {
  return category
    .split("_")
    .filter(Boolean)
    .map((part) => part[0]?.toUpperCase() + part.slice(1))
    .join(" ");
}

function isProcessedFactor(value: unknown): value is ProcessedFactor {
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

function buildTagFilters(tag: OsmTag, radius: number, lat: number, lng: number): string[] {
  const escapedKey = tag.key.replace(/"/g, '\\"');
  const escapedValue = tag.value.replace(/"/g, '\\"');
  const selector = `["${escapedKey}"="${escapedValue}"](around:${radius},${lat},${lng});`;
  return [`node${selector}`, `way${selector}`, `relation${selector}`];
}

function buildOverpassQuery(lat: number, lng: number, factor: ProcessedFactor): string {
  const tagFilters = factor.osm_tags
    .filter((tag) => tag.key.trim() && tag.value.trim())
    .flatMap((tag) => buildTagFilters(tag, factor.search_radius_m, lat, lng))
    .join("\n");

  return `
[out:json][timeout:10];
(
${tagFilters}
);
out center body;
`.trim();
}

function hasBalancedParentheses(value: string): boolean {
  let depth = 0;
  for (const char of value) {
    if (char === "(") {
      depth += 1;
    } else if (char === ")") {
      depth -= 1;
      if (depth < 0) {
        return false;
      }
    }
  }
  return depth === 0;
}

function validateListingCoordinates(lat: number, lng: number): string | null {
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
  const validTags = factor.osm_tags.filter((tag) => tag.key.trim() && tag.value.trim());
  if (!validTags.length) {
    return "Invalid factor: no osm_tags";
  }
  return null;
}

function parseOverpassAmenities(payload: OverpassResponse): Array<{ name: string; lat: number; lng: number }> {
  const seen = new Set<string>();
  const amenities: Array<{ name: string; lat: number; lng: number }> = [];

  for (const element of payload.elements ?? []) {
    const rawLat = element.center?.lat ?? element.lat;
    const rawLng = element.center?.lon ?? element.lon;
    if (!Number.isFinite(rawLat) || !Number.isFinite(rawLng)) {
      continue;
    }

    const lat = rawLat as number;
    const lng = rawLng as number;
    const key = `${element.id}:${lat}:${lng}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);

    amenities.push({
      name: element.tags?.name?.trim() || "Unnamed amenity",
      lat,
      lng,
    });
  }

  return amenities;
}

async function readErrorSnippet(response: Response): Promise<string> {
  const body = await response.text().catch(() => "");
  return body.replace(/\s+/g, " ").trim().slice(0, 240);
}

async function queryOverpass(query: string): Promise<Array<{ name: string; lat: number; lng: number }>> {
  const errors: string[] = [];

  for (const endpoint of OVERPASS_ENDPOINTS) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), OVERPASS_TIMEOUT_MS);
    let response: Response;
    try {
      response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
          Accept: "application/json",
          "User-Agent": OVERPASS_USER_AGENT,
        },
        body: new URLSearchParams({ data: query }),
        signal: controller.signal,
      });
    } catch (error) {
      const message = error instanceof Error && error.name === "AbortError" ? "timeout" : "network error";
      errors.push(`${endpoint}: ${message}`);
      continue;
    } finally {
      clearTimeout(timeoutId);
    }

    if (!response.ok) {
      const status = response.status;
      if (status === 403 || status === 406 || status === 429 || status === 504) {
        errors.push(`${endpoint}: ${status}`);
        continue;
      }
      const snippet = await readErrorSnippet(response);
      errors.push(`${endpoint}: ${status}${snippet ? ` ${snippet}` : ""}`);
      continue;
    }

    const payload = (await response.json()) as OverpassResponse;
    return parseOverpassAmenities(payload);
  }

  throw new Error(`All ${OVERPASS_ENDPOINTS.length} mirrors failed (${errors.join(", ")})`);
}

async function fetchAmenitiesForFactor(
  listingLat: number,
  listingLng: number,
  factor: ProcessedFactor,
): Promise<WorkerCategoryAmenityResult> {
  const startedAt = Date.now();
  const logPrefix = `[amenities] category=${factor.category} lat=${listingLat.toFixed(3)} lng=${listingLng.toFixed(3)} mirrors=${OVERPASS_ENDPOINTS.length}`;
  const coordinateError = validateListingCoordinates(listingLat, listingLng);
  if (coordinateError) {
    const elapsedMs = Date.now() - startedAt;
    console.log(`${logPrefix} result=failed errors="${coordinateError}" elapsed=${elapsedMs}ms`);
    return {
      category: factor.category,
      label: categoryLabel(factor.category),
      importance: factor.importance,
      searchRadiusM: factor.search_radius_m,
      status: "error",
      amenities: [],
      error: coordinateError,
    };
  }

  const factorError = validateFactorForQuery(factor);
  if (factorError) {
    const elapsedMs = Date.now() - startedAt;
    console.log(`${logPrefix} result=failed errors="${factorError}" elapsed=${elapsedMs}ms`);
    return {
      category: factor.category,
      label: categoryLabel(factor.category),
      importance: factor.importance,
      searchRadiusM: factor.search_radius_m,
      status: "error",
      amenities: [],
      error: factorError,
    };
  }

  const query = buildOverpassQuery(listingLat, listingLng, factor);
  if (!query.includes("out center body;") || !hasBalancedParentheses(query)) {
    const error = "Generated invalid Overpass query";
    const elapsedMs = Date.now() - startedAt;
    console.log(`${logPrefix} result=failed errors="${error}" elapsed=${elapsedMs}ms`);
    return {
      category: factor.category,
      label: categoryLabel(factor.category),
      importance: factor.importance,
      searchRadiusM: factor.search_radius_m,
      status: "error",
      amenities: [],
      error,
    };
  }

  try {
    const amenities = await queryOverpass(query);
    const nearest = amenities
      .map((amenity) => ({
        ...amenity,
        straightLineDistanceM: haversineDistanceMeters(listingLat, listingLng, amenity.lat, amenity.lng),
      }))
      .sort((a, b) => a.straightLineDistanceM - b.straightLineDistanceM)
      .slice(0, MAX_AMENITIES_PER_FACTOR);
    const elapsedMs = Date.now() - startedAt;
    console.log(`${logPrefix} result=success elements=${amenities.length} elapsed=${elapsedMs}ms`);

    return {
      category: factor.category,
      label: categoryLabel(factor.category),
      importance: factor.importance,
      searchRadiusM: factor.search_radius_m,
      status: "success",
      amenities: nearest,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Overpass query failed";
    const elapsedMs = Date.now() - startedAt;
    console.log(`${logPrefix} result=failed errors="${message}" elapsed=${elapsedMs}ms`);
    return {
      category: factor.category,
      label: categoryLabel(factor.category),
      importance: factor.importance,
      searchRadiusM: factor.search_radius_m,
      status: "error",
      amenities: [],
      error: message,
    };
  }
}

async function fetchAmenitiesForFactors(
  listingLat: number,
  listingLng: number,
  factors: ProcessedFactor[],
): Promise<WorkerCategoryAmenityResult[]> {
  const results: WorkerCategoryAmenityResult[] = [];

  for (const factor of factors) {
    const result = await fetchAmenitiesForFactor(listingLat, listingLng, factor);
    results.push(result);

    if (factor !== factors.at(-1)) {
      await sleep(BETWEEN_FACTOR_DELAY_MS);
    }
  }

  return results;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url);

    if (pathname === "/health") {
      return Response.json({
        ok: true,
        service: "propertyscout-worker",
        environment: env.APP_ENV,
        timestamp: new Date().toISOString(),
      });
    }

    if (pathname === "/profile" && request.method === "GET") {
      const publishableKey = getSupabasePublishableKey(env);
      const adminKey = getSupabaseAdminKey(env);
      if (!env.SUPABASE_URL || !publishableKey || !adminKey) {
        return jsonError(
          "Worker missing Supabase env vars: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY (or SUPABASE_ANON_KEY), SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY)",
          500,
        );
      }

      const authHeader = request.headers.get("Authorization");
      const token = authHeader?.startsWith("Bearer ") ? authHeader.slice("Bearer ".length).trim() : "";
      if (!token) {
        return jsonError("Missing bearer token", 401);
      }

      const user = await validateJwtAndGetUser(token, env);
      if (!user) {
        return jsonError("Invalid or expired token", 401);
      }

      try {
        const profile = await getProfileForUser(user.id, env);
        if (!profile) {
          return jsonError("Profile not found", 404);
        }

        return Response.json({
          processed_factors: Array.isArray(profile.processed_factors) ? profile.processed_factors : [],
          onboarding_complete: !!profile.onboarding_complete,
        });
      } catch {
        return jsonError("Failed to load profile", 500);
      }
    }

    if (pathname === "/amenities-overpass" && request.method === "POST") {
      const publishableKey = getSupabasePublishableKey(env);
      const adminKey = getSupabaseAdminKey(env);
      if (!env.SUPABASE_URL || !publishableKey || !adminKey) {
        return jsonError(
          "Worker missing Supabase env vars: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY (or SUPABASE_ANON_KEY), SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY)",
          500,
        );
      }

      const authHeader = request.headers.get("Authorization");
      const token = authHeader?.startsWith("Bearer ") ? authHeader.slice("Bearer ".length).trim() : "";
      if (!token) {
        return jsonError("Missing bearer token", 401);
      }

      const user = await validateJwtAndGetUser(token, env);
      if (!user) {
        return jsonError("Invalid or expired token", 401);
      }

      const payload = (await request.json().catch(() => null)) as { lat?: unknown; lng?: unknown } | null;
      const lat = typeof payload?.lat === "number" ? payload.lat : Number.NaN;
      const lng = typeof payload?.lng === "number" ? payload.lng : Number.NaN;
      const coordinateError = validateListingCoordinates(lat, lng);
      if (coordinateError) {
        return jsonError(coordinateError, 400);
      }
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
        return jsonError("Invalid coordinates payload", 400);
      }

      try {
        const profile = await getProfileForUser(user.id, env);
        if (!profile) {
          return jsonError("Profile not found", 404);
        }

        const factors = Array.isArray(profile.processed_factors) ? profile.processed_factors.filter(isProcessedFactor) : [];
        if (!factors.length) {
          return jsonError("No preferences configured", 400);
        }

        const results = await fetchAmenitiesForFactors(lat, lng, factors);
        return Response.json({ data: results });
      } catch {
        return jsonError("Failed to fetch amenities", 500);
      }
    }

    return Response.json({
      ok: true,
      message: "PropertyScout Cloudflare Worker scaffold is running.",
      hint: "Use /health for a lightweight health check.",
    });
  },
};
