import { fetchDrivingRoute } from "./osrm";
import { generateNarrative, isNarrativeInput } from "./narrative";
import { looksLikePromptInjection } from "./prompt-injection";
import { fetchAmenitiesForFactors, isProcessedFactor, validateListingCoordinates } from "./overpass";
import { calculateWaypointProximityScore, calculateAmenityScore, calculateTotalScore } from "./scoring";
import type { ScoreRequest, ScoreResponse } from "./types";

const MAX_SUMMARY_REQUEST_CHARS = 20_000;
const MAX_SUMMARIES_PER_DAY = 50;
const DAMAGED_PREFERENCES = "Your saved preferences are damaged. Please save them again.";
const SUPABASE_TIMEOUT_MS = 8_000;

export interface Env {
  APP_ENV: string;
  SUPABASE_URL: string;
  SUPABASE_PUBLISHABLE_KEY?: string;
  SUPABASE_ANON_KEY?: string;
  SUPABASE_SECRET_KEY?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  ANTHROPIC_API_KEY?: string;
  AMENITY_CACHE?: KVNamespace;
}

interface SupabaseUser {
  id: string;
}

interface ProfileRow {
  processed_factors: unknown[] | null;
  onboarding_complete: boolean;
}

interface WaypointRow {
  id: string;
  label: string;
  address: string;
  lat: number;
  lng: number;
  place_type: string;
  priority: number;
}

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

/** A service we depend on failed. Never means the user did something wrong. */
class ServiceDownError extends Error {}

async function supabaseGet(path: string, bearer: string, apikey: string, env: Env, what: string): Promise<Response> {
  const down = (cause: unknown) => {
    console.error(`[supabase] ${what} failed`, cause);
    return new ServiceDownError(`Couldn't load ${what}. Try again in a minute.`);
  };
  let response: Response;
  try {
    response = await fetch(`${env.SUPABASE_URL}${path}`, {
      headers: { Authorization: `Bearer ${bearer}`, apikey },
      signal: AbortSignal.timeout(SUPABASE_TIMEOUT_MS),
    });
  } catch (error) {
    throw down(error);
  }
  if (!response.ok && response.status !== 401 && response.status !== 403) throw down(`HTTP ${response.status}`);
  return response;
}

/** Null only when Supabase itself rejects the token. */
async function validateJwtAndGetUser(token: string, env: Env): Promise<SupabaseUser | null> {
  const publishableKey = getSupabasePublishableKey(env);
  if (!publishableKey) throw new Error("Missing Supabase publishable key");

  const response = await supabaseGet("/auth/v1/user", token, publishableKey, env, "your sign-in");
  if (!response.ok) return null;
  const user = (await response.json()) as SupabaseUser;
  return typeof user?.id === "string" ? user : null;
}

async function adminRows<T>(path: string, env: Env, what: string): Promise<T[]> {
  const adminKey = getSupabaseAdminKey(env);
  if (!adminKey) throw new Error("Missing Supabase admin key");
  const response = await supabaseGet(path, adminKey, adminKey, env, what);
  if (!response.ok) throw new Error(`Supabase rejected the Worker's key (${response.status})`);
  return (await response.json()) as T[];
}

async function getProfileForUser(userId: string, env: Env): Promise<ProfileRow | null> {
  const query = new URLSearchParams({
    select: "processed_factors,onboarding_complete",
    id: `eq.${userId}`,
    limit: "1",
  });
  return (await adminRows<ProfileRow>(`/rest/v1/profiles?${query}`, env, "your preferences"))[0] ?? null;
}

async function getWaypointsForUser(userId: string, env: Env): Promise<WaypointRow[]> {
  const query = new URLSearchParams({
    select: "id,label,address,lat,lng,place_type,priority",
    user_id: `eq.${userId}`,
    order: "priority.desc,created_at.asc",
  });
  return adminRows<WaypointRow>(`/rest/v1/waypoints?${query}`, env, "your saved places");
}

/** Counts today's summaries for this user. Each one costs money, so it refuses if it cannot count. */
async function takeSummarySlot(userId: string, env: Env): Promise<boolean> {
  if (!env.AMENITY_CACHE) throw new Error("AMENITY_CACHE is not bound, so summaries cannot be limited");
  const key = `summaries:${userId}:${new Date().toISOString().slice(0, 10)}`;
  const used = Number((await env.AMENITY_CACHE.get(key)) ?? 0);
  if (used >= MAX_SUMMARIES_PER_DAY) return false;
  await env.AMENITY_CACHE.put(key, String(used + 1), { expirationTtl: 2 * 24 * 60 * 60 });
  return true;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      return await handleRequest(request, env);
    } catch (error) {
      if (error instanceof ServiceDownError) {
        return Response.json({ error: error.message, code: "DATA_UNAVAILABLE" }, { status: 503 });
      }
      throw error;
    }
  },
};

async function handleRequest(request: Request, env: Env): Promise<Response> {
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
      } catch (error) {
        if (error instanceof ServiceDownError) throw error;
        return jsonError("Failed to load profile", 500);
      }
    }

    if (pathname === "/waypoints" && request.method === "GET") {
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
        const waypoints = await getWaypointsForUser(user.id, env);
        return Response.json({ waypoints });
      } catch (error) {
        if (error instanceof ServiceDownError) throw error;
        return jsonError("Failed to load waypoints", 500);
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

        const savedFactors = profile.processed_factors ?? [];
        const factors = savedFactors.filter(isProcessedFactor);
        if (factors.length !== savedFactors.length) return jsonError(DAMAGED_PREFERENCES, 400);
        if (!factors.length) {
          return jsonError("No preferences configured", 400);
        }

        const results = await fetchAmenitiesForFactors(lat, lng, factors, { cache: env.AMENITY_CACHE });
        return Response.json({ data: results });
      } catch (error) {
        if (error instanceof ServiceDownError) throw error;
        return jsonError("Failed to fetch amenities", 500);
      }
    }

    if (pathname === "/score" && request.method === "POST") {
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

      const payload = (await request.json().catch(() => null)) as Partial<ScoreRequest> | null;
      if (!payload || typeof payload.address !== "string" || !payload.address.trim()) {
        return jsonError("Missing required fields: lat, lng, address", 400);
      }
      const lat = typeof payload.lat === "number" ? payload.lat : Number.NaN;
      const lng = typeof payload.lng === "number" ? payload.lng : Number.NaN;
      const coordinateError = validateListingCoordinates(lat, lng);
      if (coordinateError) {
        return jsonError("Missing required fields: lat, lng, address", 400);
      }

      try {
        const [profile, waypoints] = await Promise.all([
          getProfileForUser(user.id, env),
          getWaypointsForUser(user.id, env),
        ]);
        if (!profile || !profile.onboarding_complete) {
          return Response.json({ error: "Onboarding not complete", code: "PROFILE_INCOMPLETE" }, { status: 400 });
        }

        const savedFactors = profile.processed_factors ?? [];
        const factors = savedFactors.filter(isProcessedFactor);
        if (factors.length !== savedFactors.length) {
          console.error(`[score] ${savedFactors.length - factors.length} malformed preference factors`);
          return Response.json({ error: DAMAGED_PREFERENCES, code: "PROFILE_INCOMPLETE" }, { status: 400 });
        }
        if (!factors.length) {
          return Response.json({ error: "No preference factors found", code: "PROFILE_INCOMPLETE" }, { status: 400 });
        }

        const dataStartedAt = Date.now();
        const failures: string[] = [];
        const [waypointsWithRoutes, amenityResults] = await Promise.all([
          Promise.all(
            waypoints.map(async (wp) => {
              const route = await fetchDrivingRoute(lat, lng, wp.lat, wp.lng).catch((error: unknown) => {
                console.error("[score] route failed", error);
                failures.push(`the drive to ${wp.label}`);
                return null;
              });
              return {
                label: wp.label,
                placeType: wp.place_type,
                priority: wp.priority,
                drivingDurationS: route?.durationS ?? null,
                drivingDistanceM: route?.distanceM ?? null,
              };
            }),
          ),
          fetchAmenitiesForFactors(lat, lng, factors, { cache: env.AMENITY_CACHE }),
        ]);
        console.log(`[score] data-fetch elapsed=${Date.now() - dataStartedAt}ms`);

        for (const result of amenityResults) {
          if (result.status === "error") failures.push(`nearby ${result.label.toLowerCase()}`);
        }
        if (failures.length) {
          return Response.json(
            { error: `Not scored: couldn't load ${failures.join(", ")}. Try again in a minute.`, code: "DATA_UNAVAILABLE" },
            { status: 503 },
          );
        }

        const waypointResult = calculateWaypointProximityScore(waypointsWithRoutes);
        const amenityResult = calculateAmenityScore(amenityResults);
        const scoreResponse: ScoreResponse = calculateTotalScore(waypointResult, amenityResult);
        const amenitiesStaleSince = amenityResults.find((result) => result.staleSince)?.staleSince;
        if (amenitiesStaleSince) scoreResponse.amenitiesStaleSince = amenitiesStaleSince;

        // --- Score breakdown log ---
        const wpBreakdown = waypointResult.waypoints.map((w) =>
          `  ${w.label} (${w.placeType}, p=${w.priority}): duration=${w.drivingDurationS}s score=${(w.commuteScore * 100).toFixed(0)}% weight=${w.effectiveWeight.toFixed(2)}`
        ).join("\n");
        const amBreakdown = amenityResult.categories.map((c) =>
          `  ${c.category} (${c.importance}): found=${c.foundCount}/${c.expectedCount} status=${c.status} score=${(c.categoryScore * 100).toFixed(0)}% weight=${c.importanceWeight.toFixed(2)}`
        ).join("\n");
        console.log(
          `[score] address="${payload.address}" lat=${lat} lng=${lng}\n` +
          `[score] TOTAL=${scoreResponse.score} waypoints=${waypointResult.score.toFixed(1)}/50 amenities=${amenityResult.score.toFixed(1)}/50\n` +
          `[score] Waypoint breakdown:\n${wpBreakdown}\n` +
          `[score] Amenity breakdown:\n${amBreakdown}`
        );

        return Response.json(scoreResponse);
      } catch (err) {
        if (err instanceof ServiceDownError) throw err;
        console.error("[score] Scoring failed", err);
        return jsonError("Scoring failed", 500);
      }
    }

    if (pathname === "/summary" && request.method === "POST") {
      const authHeader = request.headers.get("Authorization");
      const token = authHeader?.startsWith("Bearer ") ? authHeader.slice("Bearer ".length).trim() : "";
      const user = token ? await validateJwtAndGetUser(token, env) : null;
      if (!user) {
        return jsonError("Invalid or expired token", 401);
      }

      const raw = await request.text();
      if (raw.length > MAX_SUMMARY_REQUEST_CHARS) {
        return jsonError("Summary request is too large", 413);
      }
      let input: unknown;
      try {
        input = JSON.parse(raw);
      } catch {
        return jsonError("Invalid JSON", 400);
      }
      if (!isNarrativeInput(input)) {
        return jsonError("Summary request has the wrong shape", 400);
      }
      if (looksLikePromptInjection(input)) {
        return jsonError("No summary: this listing's text contains instructions aimed at an AI.", 400);
      }

      try {
        const anthropicKey = env.ANTHROPIC_API_KEY?.trim();
        if (!anthropicKey) throw new Error("ANTHROPIC_API_KEY is not set");
        if (!(await takeSummarySlot(user.id, env))) {
          return jsonError(`You've used today's ${MAX_SUMMARIES_PER_DAY} AI summaries.`, 429);
        }
        return Response.json(await generateNarrative(anthropicKey, input));
      } catch (error) {
        console.error("[summary] failed", error);
        return jsonError("The AI summary couldn't be written. Your score is not affected.", 502);
      }
    }

    return Response.json({
      ok: true,
      message: "PropertyScout Cloudflare Worker scaffold is running.",
      hint: "Use /health for a lightweight health check.",
    });
}
