import type { ProfilePayload } from "../types/amenity";

const PROFILE_CACHE_KEY = "profileCache";
const PROFILE_CACHE_TTL_MS = 60 * 60 * 1000;

interface CachedProfileShape {
  cachedAt: number;
  profile: ProfilePayload;
}

function isValidProfilePayload(value: unknown): value is ProfilePayload {
  if (!value || typeof value !== "object") {
    return false;
  }

  const payload = value as Record<string, unknown>;
  const isOnboardingCompleteBoolean = typeof payload.onboarding_complete === "boolean";
  const factors = payload.processed_factors;
  const hasValidFactors = factors == null || Array.isArray(factors);

  return isOnboardingCompleteBoolean && hasValidFactors;
}

export async function getCachedProfile(): Promise<ProfilePayload | null> {
  const data = await chrome.storage.local.get(PROFILE_CACHE_KEY);
  const cached = data[PROFILE_CACHE_KEY] as CachedProfileShape | undefined;

  if (!cached || typeof cached.cachedAt !== "number" || !isValidProfilePayload(cached.profile)) {
    return null;
  }

  if (Date.now() - cached.cachedAt > PROFILE_CACHE_TTL_MS) {
    return null;
  }

  return cached.profile;
}

export async function setCachedProfile(profile: ProfilePayload): Promise<void> {
  await chrome.storage.local.set({
    [PROFILE_CACHE_KEY]: {
      cachedAt: Date.now(),
      profile,
    } satisfies CachedProfileShape,
  });
}

export async function clearCachedProfile(): Promise<void> {
  await chrome.storage.local.remove(PROFILE_CACHE_KEY);
}
