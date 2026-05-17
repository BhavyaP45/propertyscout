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

    return Response.json({
      ok: true,
      message: "PropertyScout Cloudflare Worker scaffold is running.",
      hint: "Use /health for a lightweight health check.",
    });
  },
};
