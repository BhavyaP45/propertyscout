import { defineBackground } from "wxt/utils/define-background";
import { getAuthToken, setAuthToken } from "../lib/auth";
import { fetchAllAmenities } from "../lib/amenities";
import { clearCachedProfile, getCachedProfile, setCachedProfile } from "../lib/profile-cache";
import type { AmenityResponse, ExtensionMessage } from "../lib/messages";
import type { ProcessedFactor, ProfilePayload } from "../types/amenity";

const WORKER_URL = import.meta.env.WXT_PUBLIC_WORKER_URL ?? "http://localhost:3000";

const buildWorkerUrl = (path: string) => new URL(path, WORKER_URL).toString();

function getWorkerCandidates(path: string): string[] {
  const configured = buildWorkerUrl(path);
  const urls: string[] = [];

  // Wrangler dev typically serves workers on 8787.
  if (configured.includes("localhost:3000") || configured.includes("127.0.0.1:3000")) {
    // Prefer worker dev ports before the web app dev port.
    urls.push(configured.replace(":3000", ":8787"));
    urls.push(configured.replace(":3000", ":8788"));
    urls.push(configured);
  } else {
    urls.push(configured);
  }

  if (configured.includes("localhost:8787")) {
    urls.push(configured.replace("localhost:8787", "localhost:8788"));
  }

  if (configured.includes("127.0.0.1:8787")) {
    urls.push(configured.replace("127.0.0.1:8787", "127.0.0.1:8788"));
  }

  return [...new Set(urls)];
}

async function parseErrorMessage(response: Response): Promise<string> {
  try {
    const payload = (await response.json()) as { error?: string; message?: string };
    return payload.error ?? payload.message ?? `HTTP ${response.status}`;
  } catch {
    return `HTTP ${response.status}`;
  }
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

    const candidate = tag as Record<string, unknown>;
    return typeof candidate.key === "string" && typeof candidate.value === "string";
  });
}

function normalizeProfilePayload(value: unknown): ProfilePayload | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const payload = value as Record<string, unknown>;
  const onboardingComplete = payload.onboarding_complete;
  const rawFactors = payload.processed_factors;
  if (typeof onboardingComplete !== "boolean" || !Array.isArray(rawFactors)) {
    return null;
  }

  const processedFactors = rawFactors.filter(isProcessedFactor);
  return {
    processed_factors: processedFactors,
    onboarding_complete: onboardingComplete,
  };
}

async function fetchProfileFromWorker(token: string): Promise<ProfilePayload> {
  let lastError: Error | null = null;
  const candidates = getWorkerCandidates("/profile");
  const attemptErrors: string[] = [];

  for (const url of candidates) {
    try {
      const response = await fetch(url, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (response.status === 401) {
        throw new Error("AUTH_EXPIRED");
      }

      if (!response.ok) {
        const workerError = await parseErrorMessage(response);
        throw new Error(`PROFILE_FETCH_FAILED:${workerError} (${url})`);
      }

      const payload = (await response.json()) as unknown;
      const profile = normalizeProfilePayload(payload);
      if (!profile) {
        throw new Error(`PROFILE_INVALID_RESPONSE (${url})`);
      }

      return profile;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown profile fetch error";
      if (message === "AUTH_EXPIRED") {
        throw error instanceof Error ? error : new Error("AUTH_EXPIRED");
      }
      const attemptError = `PROFILE_FETCH_FAILED:${message} (${url})`;
      attemptErrors.push(attemptError);
      lastError = new Error(attemptError);
    }
  }

  const meaningfulError = attemptErrors.find((error) => !error.includes("Failed to fetch"));
  if (meaningfulError) {
    throw new Error(meaningfulError);
  }

  throw lastError ?? new Error("PROFILE_FETCH_FAILED:Unknown error");
}

async function getProfileWithCache(token: string): Promise<ProfilePayload> {
  const cached = await getCachedProfile();
  if (cached) {
    return cached;
  }

  const profile = await fetchProfileFromWorker(token);
  await setCachedProfile(profile);
  return profile;
}

async function sendAmenityProgress(
  tabId: number | undefined,
  requestId: string | undefined,
  category: string,
  status: "loading" | "done" | "error",
  error?: string,
): Promise<void> {
  if (!Number.isInteger(tabId)) {
    return;
  }

  try {
    await chrome.tabs.sendMessage(tabId as number, {
      type: "FETCH_AMENITIES_PROGRESS",
      payload: {
        requestId,
        category,
        status,
        error,
      },
    });
  } catch {
    // Content script may have navigated or been unloaded.
  }
}

async function handleFetchAmenities(
  payload: { lat: number; lng: number; requestId?: string },
  tabId: number | undefined,
): Promise<AmenityResponse> {
  if (!Number.isFinite(payload.lat) || !Number.isFinite(payload.lng)) {
    return {
      success: false,
      error: "No coordinates available",
      code: "NO_COORDINATES",
    };
  }

  const token = await getAuthToken();
  if (!token) {
    return {
      success: false,
      error: "Not authenticated",
      code: "AUTH_EXPIRED",
    };
  }

  let profile: ProfilePayload;
  try {
    profile = await getProfileWithCache(token);
  } catch (error) {
    const message = error instanceof Error ? error.message : "UNKNOWN";
    if (message === "AUTH_EXPIRED") {
      await clearCachedProfile();
      return {
        success: false,
        error: "Authentication expired. Please sign in again.",
        code: "AUTH_EXPIRED",
      };
    }

    return {
      success: false,
      error: `Unable to load user profile: ${message}`,
      code: "NETWORK_ERROR",
    };
  }

  const factors = profile.processed_factors ?? [];
  if (!factors.length) {
    return {
      success: false,
      error: "No preferences configured",
      code: "PROFILE_INCOMPLETE",
    };
  }

  try {
    const data = await fetchAllAmenities(payload.lat, payload.lng, factors, async (event) => {
      await sendAmenityProgress(tabId, payload.requestId, event.category, event.status, event.error);
    });
    return { success: true, data };
  } catch {
    return {
      success: false,
      error: "Unable to fetch amenities",
      code: "UNKNOWN",
    };
  }
}

export default defineBackground(() => {
  chrome.runtime.onMessageExternal.addListener((message: ExtensionMessage, _sender, sendResponse) => {
    if (message.type === "AUTH_TOKEN" && typeof message.token === "string") {
      void setAuthToken(message.token)
        .then(async () => {
          await clearCachedProfile();
          sendResponse({ success: true });
        })
        .catch(() => sendResponse({ success: false }));
      return true;
    }
    return false;
  });

  chrome.runtime.onMessage.addListener((message: ExtensionMessage, sender, sendResponse) => {
    if (message.type === "GET_AUTH_STATUS") {
      void getAuthToken().then((token) => sendResponse({ authenticated: !!token }));
      return true;
    }

    if (message.type === "FETCH_AMENITIES") {
      void handleFetchAmenities(message.payload, sender.tab?.id).then(sendResponse);
      return true;
    }

    return false;
  });
});
