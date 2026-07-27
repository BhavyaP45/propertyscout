import { fetchDrivingRoute } from "./osrm";
import { generateNarrative } from "./narrative";
import { fetchAmenitiesForFactors, isProcessedFactor, validateListingCoordinates } from "./overpass";
import { calculateWaypointProximityScore, calculateAmenityScore, calculateTotalScore } from "./scoring";
import type { ScoreRequest, ScoreResponse } from "./types";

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

async function getWaypointsForUser(userId: string, env: Env): Promise<WaypointRow[]> {
  const adminKey = getSupabaseAdminKey(env);
  if (!adminKey) {
    throw new Error("Missing Supabase admin key");
  }

  const query = new URLSearchParams({
    select: "id,label,address,lat,lng,place_type,priority",
    user_id: `eq.${userId}`,
    order: "priority.desc,created_at.asc",
  });
  const response = await fetch(`${env.SUPABASE_URL}/rest/v1/waypoints?${query.toString()}`, {
    headers: {
      Authorization: `Bearer ${adminKey}`,
      apikey: adminKey,
    },
  });

  if (!response.ok) {
    throw new Error(`Waypoints query failed (${response.status})`);
  }

  return (await response.json()) as WaypointRow[];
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
      } catch {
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

        const factors = Array.isArray(profile.processed_factors) ? profile.processed_factors.filter(isProcessedFactor) : [];
        if (!factors.length) {
          return jsonError("No preferences configured", 400);
        }

        const results = await fetchAmenitiesForFactors(lat, lng, factors, { cache: env.AMENITY_CACHE });
        return Response.json({ data: results });
      } catch {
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

        const factors = Array.isArray(profile.processed_factors) ? profile.processed_factors.filter(isProcessedFactor) : [];
        if (!factors.length) {
          return Response.json({ error: "No preference factors found", code: "PROFILE_INCOMPLETE" }, { status: 400 });
        }

        const dataStartedAt = Date.now();
        const [waypointsWithRoutes, amenityResults] = await Promise.all([
          Promise.all(
            waypoints.map(async (wp) => {
              const route = await fetchDrivingRoute(lat, lng, wp.lat, wp.lng);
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

        const waypointResult = calculateWaypointProximityScore(waypointsWithRoutes);
        const amenityResult = calculateAmenityScore(amenityResults);
        const scoreResponse: ScoreResponse = calculateTotalScore(waypointResult, amenityResult);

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

        // Claude narrative generation is bounded and falls back gracefully.
        const anthropicKey = env.ANTHROPIC_API_KEY?.trim();
        if (anthropicKey) {
          const narrativeStartedAt = Date.now();
          const narrative = await generateNarrative(anthropicKey, {
            address: payload.address as string,
            description: typeof payload.description === "string" ? payload.description : null,
            propertyType: typeof payload.propertyType === "string" ? payload.propertyType : null,
            scoreResponse,
          });
          scoreResponse.strengths = narrative.strengths;
          scoreResponse.weaknesses = narrative.weaknesses;
          console.log(`[score] narrative elapsed=${Date.now() - narrativeStartedAt}ms`);
        }

        return Response.json(scoreResponse);
      } catch (err) {
        console.error("[score] Scoring failed", err);
        return jsonError("Scoring failed", 500);
      }
    }

    return Response.json({
      ok: true,
      message: "PropertyScout Cloudflare Worker scaffold is running.",
      hint: "Use /health for a lightweight health check.",
    });
  },
};
