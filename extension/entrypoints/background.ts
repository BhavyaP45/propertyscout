import { defineBackground } from "wxt/utils/define-background";
import { clearAuthToken, getAuthToken, getTokenTTL, setAuthToken } from "../lib/auth";
import { enrichAmenitiesWithTravelTimes, queryOSRM } from "../lib/amenities";
import { haversineDistanceM } from "../lib/geo";
import { addSummaryToCachedScore, clearScoreCache, getCachedScore, setCachedScore } from "../lib/score-cache";
import { loadTaste, personalScore, saveTasteListing, toTasteListing, type Personal } from "../lib/taste";
import type { AmenityResponse, ExtensionMessage, ScoreResponse, SummaryResponse, WaypointResponse, WorkerAmenitiesOverpassResponse } from "../lib/messages";
import type { WorkerCategoryAmenityResult } from "../types/amenity";
import type { ListingData } from "../types/listing";
import type { ListingSummary, ScoreResult } from "../types/score";
import type { Waypoint, WaypointWithTravel } from "../types/waypoint";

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

function isWorkerAmenityResult(value: unknown): value is WorkerCategoryAmenityResult {
  if (!value || typeof value !== "object") {
    return false;
  }

  const category = value as Record<string, unknown>;
  if (
    typeof category.category !== "string" ||
    typeof category.label !== "string" ||
    typeof category.importance !== "string" ||
    typeof category.searchRadiusM !== "number" ||
    (category.status !== "success" && category.status !== "error") ||
    !Array.isArray(category.amenities)
  ) {
    return false;
  }

  if (category.error !== undefined && typeof category.error !== "string") {
    return false;
  }

  return (category.amenities as unknown[]).every((amenity) => {
    if (!amenity || typeof amenity !== "object") {
      return false;
    }
    const parsedAmenity = amenity as Record<string, unknown>;
    return (
      typeof parsedAmenity.name === "string" &&
      typeof parsedAmenity.lat === "number" &&
      typeof parsedAmenity.lng === "number" &&
      typeof parsedAmenity.straightLineDistanceM === "number"
    );
  });
}

function normalizeWorkerAmenitiesResponse(value: WorkerAmenitiesOverpassResponse | unknown): WorkerCategoryAmenityResult[] | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const payload = value as Record<string, unknown>;
  if (!Array.isArray(payload.data)) {
    return null;
  }

  const categories = payload.data.filter(isWorkerAmenityResult);
  if (categories.length !== payload.data.length) {
    return null;
  }

  return categories;
}

async function fetchAmenitiesFromWorker(
  token: string,
  payload: { lat: number; lng: number },
): Promise<WorkerCategoryAmenityResult[]> {
  let lastError: Error | null = null;
  const candidates = getWorkerCandidates("/amenities-overpass");
  const attemptErrors: string[] = [];

  for (const url of candidates) {
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      if (response.status === 401) {
        throw new Error("AUTH_EXPIRED");
      }

      if (!response.ok) {
        const workerError = await parseErrorMessage(response);
        throw new Error(`AMENITIES_FETCH_FAILED:${workerError} (${url})`);
      }

      const responsePayload = (await response.json()) as unknown;
      const categories = normalizeWorkerAmenitiesResponse(responsePayload);
      if (!categories) {
        throw new Error(`AMENITIES_INVALID_RESPONSE (${url})`);
      }

      return categories;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown profile fetch error";
      if (message === "AUTH_EXPIRED") {
        throw error instanceof Error ? error : new Error("AUTH_EXPIRED");
      }
      const attemptError = `AMENITIES_FETCH_FAILED:${message} (${url})`;
      attemptErrors.push(attemptError);
      lastError = new Error(attemptError);
    }
  }

  const meaningfulError = attemptErrors.find((error) => !error.includes("Failed to fetch"));
  if (meaningfulError) {
    throw new Error(meaningfulError);
  }

  throw lastError ?? new Error("AMENITIES_FETCH_FAILED:Unknown error");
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

  let sourceCategories: WorkerCategoryAmenityResult[];
  try {
    sourceCategories = await fetchAmenitiesFromWorker(token, { lat: payload.lat, lng: payload.lng });
  } catch (error) {
    const message = error instanceof Error ? error.message : "UNKNOWN";
    if (message === "AUTH_EXPIRED") {
      await clearAuthToken();
      return {
        success: false,
        error: "Authentication expired. Please sign in again.",
        code: "AUTH_EXPIRED",
      };
    }
    if (message.includes("No preferences configured")) {
      return {
        success: false,
        error: "No preferences configured",
        code: "PROFILE_INCOMPLETE",
      };
    }

    return {
      success: false,
      error: `Unable to fetch amenities: ${message}`,
      code: "NETWORK_ERROR",
    };
  }

  if (!sourceCategories.length) {
    return {
      success: false,
      error: "No preferences configured",
      code: "PROFILE_INCOMPLETE",
    };
  }

  try {
    const data = await enrichAmenitiesWithTravelTimes(payload.lat, payload.lng, sourceCategories, async (event) => {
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

async function fetchWaypointsFromWorker(token: string): Promise<Waypoint[]> {
  let lastError: Error | null = null;
  const candidates = getWorkerCandidates("/waypoints");
  const attemptErrors: string[] = [];

  for (const url of candidates) {
    try {
      const response = await fetch(url, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (response.status === 401) {
        throw new Error("AUTH_EXPIRED");
      }

      if (!response.ok) {
        const workerError = await parseErrorMessage(response);
        throw new Error(`WAYPOINTS_FETCH_FAILED:${workerError} (${url})`);
      }

      const payload = (await response.json()) as { waypoints?: unknown };
      if (!Array.isArray(payload.waypoints)) {
        throw new Error(`WAYPOINTS_INVALID_RESPONSE (${url})`);
      }

      return payload.waypoints as Waypoint[];
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown fetch error";
      if (message === "AUTH_EXPIRED") {
        throw error instanceof Error ? error : new Error("AUTH_EXPIRED");
      }
      const attemptError = `WAYPOINTS_FETCH_FAILED:${message} (${url})`;
      attemptErrors.push(attemptError);
      lastError = new Error(attemptError);
    }
  }

  const meaningfulError = attemptErrors.find((error) => !error.includes("Failed to fetch"));
  if (meaningfulError) {
    throw new Error(meaningfulError);
  }

  throw lastError ?? new Error("WAYPOINTS_FETCH_FAILED:Unknown error");
}

async function handleFetchWaypoints(
  payload: { lat: number; lng: number },
): Promise<WaypointResponse> {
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

  let waypoints: Waypoint[];
  try {
    waypoints = await fetchWaypointsFromWorker(token);
  } catch (error) {
    const message = error instanceof Error ? error.message : "UNKNOWN";
    if (message === "AUTH_EXPIRED") {
      await clearAuthToken();
      return {
        success: false,
        error: "Authentication expired. Please sign in again.",
        code: "AUTH_EXPIRED",
      };
    }
    return {
      success: false,
      error: `Unable to fetch waypoints: ${message}`,
      code: "NETWORK_ERROR",
    };
  }

  if (!waypoints.length) {
    return {
      success: false,
      error: "No waypoints saved",
      code: "NO_WAYPOINTS",
    };
  }

  const results = await Promise.all(
    waypoints.map(async (waypoint) => {
      const straightLineDistanceM = haversineDistanceM(
        payload.lat,
        payload.lng,
        waypoint.lat,
        waypoint.lng,
      );

      let driving: WaypointWithTravel["driving"] = null;
      let routeError: string | undefined;
      try {
        driving = await queryOSRM(
          payload.lat,
          payload.lng,
          waypoint.lat,
          waypoint.lng,
          "driving",
        );
      } catch (error) {
        routeError = error instanceof Error ? error.message : "Route request failed";
      }

      return {
        ...waypoint,
        straightLineDistanceM,
        driving,
        routeError,
      };
    }),
  );

  return { success: true, data: results };
}

/** The Worker refused and gave a reason, which the user should see as written. */
class RefusedError extends Error {
  constructor(message: string, readonly code: "PROFILE_INCOMPLETE" | "DATA_UNAVAILABLE") {
    super(message);
  }
}

async function fetchScoreFromWorker(
  token: string,
  payload: ListingData,
): Promise<ScoreResult> {
  let lastError: Error | null = null;
  const candidates = getWorkerCandidates("/score");
  const attemptErrors: string[] = [];

  for (const url of candidates) {
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          address: payload.address,
          lat: payload.lat,
          lng: payload.lng,
          mlsNumber: payload.mlsNumber,
          description: payload.description,
          propertyType: payload.propertyType,
        }),
      });

      if (response.status === 401) {
        throw new Error("AUTH_EXPIRED");
      }

      if (response.status === 429) {
        throw new Error("RATE_LIMITED");
      }

      if (!response.ok) {
        const errorPayload = (await response.json().catch(() => ({}))) as { error?: string; code?: string };
        if (errorPayload.error && (errorPayload.code === "PROFILE_INCOMPLETE" || errorPayload.code === "DATA_UNAVAILABLE")) {
          throw new RefusedError(errorPayload.error, errorPayload.code);
        }
        throw new Error(`SCORE_FETCH_FAILED:${errorPayload.error ?? `HTTP ${response.status}`} (${url})`);
      }

      return (await response.json()) as ScoreResult;
    } catch (error) {
      if (error instanceof RefusedError) throw error;
      const message = error instanceof Error ? error.message : "Unknown error";
      if (message === "AUTH_EXPIRED" || message === "RATE_LIMITED") {
        throw error instanceof Error ? error : new Error(message);
      }
      const attemptError = `SCORE_FETCH_FAILED:${message} (${url})`;
      attemptErrors.push(attemptError);
      lastError = new Error(attemptError);
    }
  }

  const meaningfulError = attemptErrors.find((error) => !error.includes("Failed to fetch"));
  if (meaningfulError) {
    throw new Error(meaningfulError);
  }

  throw lastError ?? new Error("SCORE_FETCH_FAILED:Unknown error");
}

/** Remembers the listing for comparisons and scores it with the weights learned from past picks. */
async function applyTaste(id: string, address: string, result: ScoreResult): Promise<Personal | null> {
  try {
    const listing = toTasteListing(id, address, result);
    if (!result.amenitiesStaleSince) await saveTasteListing(listing);
    return personalScore(listing.features, (await loadTaste()).picks);
  } catch (error) {
    console.error("[taste] failed", error);
    return { error: "Your personal score couldn't be worked out." };
  }
}

async function handleScoreListing(payload: ListingData): Promise<ScoreResponse> {
  if (!Number.isFinite(payload.lat) || !Number.isFinite(payload.lng)) {
    return {
      success: false,
      error: "No coordinates available for this listing",
      code: "UNKNOWN",
    };
  }

  const cacheKey = payload.mlsNumber ?? payload.address;
  const cached = await getCachedScore(cacheKey);
  if (cached) {
    return { success: true, data: cached, cached: true, personal: await applyTaste(cacheKey, payload.address, cached) };
  }

  const token = await getAuthToken();
  if (!token) {
    return { success: false, error: "Not authenticated", code: "AUTH_EXPIRED" };
  }

  try {
    const result = await fetchScoreFromWorker(token, payload);
    if (!result.amenitiesStaleSince) {
      await setCachedScore(cacheKey, result);
    }
    return { success: true, data: result, cached: false, personal: await applyTaste(cacheKey, payload.address, result) };
  } catch (error) {
    if (error instanceof RefusedError) {
      return { success: false, error: error.message, code: error.code };
    }
    const message = error instanceof Error ? error.message : "UNKNOWN";
    if (message === "AUTH_EXPIRED") {
      await clearAuthToken();
      return { success: false, error: "Authentication expired. Please sign in again.", code: "AUTH_EXPIRED" };
    }
    if (message === "RATE_LIMITED") {
      return { success: false, error: "Daily scoring limit reached", code: "RATE_LIMITED" };
    }
    return { success: false, error: `Unable to score listing: ${message}`, code: "NETWORK_ERROR" };
  }
}

async function handleSummarizeListing(listing: ListingData, score: ScoreResult): Promise<SummaryResponse> {
  const token = await getAuthToken();
  if (!token) return { success: false, error: "Sign in again to get a summary." };

  const body = JSON.stringify({
    address: listing.address,
    description: listing.description,
    propertyType: listing.propertyType,
    scoreResponse: score,
  });
  for (const url of getWorkerCandidates("/summary")) {
    let response: Response;
    try {
      response = await fetch(url, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body,
      });
    } catch (error) {
      console.warn(`[summary] ${url} unreachable`, error);
      continue;
    }
    if (!response.ok) return { success: false, error: await parseErrorMessage(response) };

    const summary = (await response.json()) as Partial<ListingSummary>;
    if (!Array.isArray(summary.strengths) || !Array.isArray(summary.weaknesses)) {
      return { success: false, error: "The scoring service doesn't support summaries yet. Deploy the latest Worker." };
    }
    const data = { strengths: summary.strengths, weaknesses: summary.weaknesses };
    await addSummaryToCachedScore(listing.mlsNumber ?? listing.address, data);
    return { success: true, data };
  }
  return { success: false, error: "Couldn't reach the scoring service." };
}

export default defineBackground(() => {
  chrome.runtime.onMessageExternal.addListener((message: ExtensionMessage, _sender, sendResponse) => {
    if (message.type === "AUTH_TOKEN" && typeof message.token === "string") {
      void setAuthToken(message.token).then(() => sendResponse({ success: true }));
      return true;
    }

    if (message.type === "CLEAR_SCORE_CACHE") {
      void clearScoreCache().then(() => sendResponse({ success: true }));
      return true;
    }

    return false;
  });

  chrome.runtime.onMessage.addListener((message: ExtensionMessage, sender, sendResponse) => {
    if (message.type === "GET_AUTH_STATUS") {
      void getAuthToken().then((token) => sendResponse({ authenticated: !!token }));
      return true;
    }

    if (message.type === "GET_TOKEN_TTL") {
      void getTokenTTL().then((ttl) => sendResponse({ ttl }));
      return true;
    }

    if (message.type === "LOGOUT") {
      void clearAuthToken().then(() => sendResponse({ success: true }));
      return true;
    }

    if (message.type === "FETCH_AMENITIES") {
      void handleFetchAmenities(message.payload, sender.tab?.id).then(sendResponse);
      return true;
    }

    if (message.type === "FETCH_WAYPOINTS") {
      void handleFetchWaypoints(message.payload).then(sendResponse);
      return true;
    }

    if (message.type === "SUMMARIZE_LISTING") {
      void handleSummarizeListing(message.payload.listing, message.payload.score).then(sendResponse, (error: unknown) => {
        console.error("[summary] failed", error);
        sendResponse({ success: false, error: "The summary failed unexpectedly." });
      });
      return true;
    }

    if (message.type === "SCORE_LISTING") {
      void handleScoreListing(message.payload).then(sendResponse);
      return true;
    }

    return false;
  });
});
