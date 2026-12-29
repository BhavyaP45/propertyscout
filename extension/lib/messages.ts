import type { ListingData } from "../types/listing";
import type { Personal } from "./taste";
import type { ListingSummary, ScoreResult } from "../types/score";
import type { CategoryAmenityResult, WorkerCategoryAmenityResult } from "../types/amenity";
import type { WaypointWithTravel } from "../types/waypoint";

export type ExtensionMessage =
  | { type: "SCORE_LISTING"; payload: ListingData }
  | { type: "SUMMARIZE_LISTING"; payload: { listing: ListingData; score: ScoreResult } }
  | { type: "AUTH_TOKEN"; token: string }
  | { type: "CLEAR_SCORE_CACHE" }
  | { type: "GET_AUTH_STATUS" }
  | { type: "GET_TOKEN_TTL" }
  | { type: "LOGOUT" }
  | { type: "FETCH_AMENITIES"; payload: { lat: number; lng: number; requestId?: string } }
  | { type: "FETCH_WAYPOINTS"; payload: { lat: number; lng: number } };

export type ScoreResponse =
  | { success: true; data: ScoreResult; cached: boolean; personal: Personal | null }
  | {
      success: false;
      error: string;
      code: "AUTH_EXPIRED" | "RATE_LIMITED" | "NETWORK_ERROR" | "PROFILE_INCOMPLETE" | "DATA_UNAVAILABLE" | "UNKNOWN";
    };

export type SummaryResponse = { success: true; data: ListingSummary } | { success: false; error: string };

export type AmenityResponse =
  | { success: true; data: CategoryAmenityResult[] }
  | {
      success: false;
      error: string;
      code: "AUTH_EXPIRED" | "PROFILE_INCOMPLETE" | "NO_COORDINATES" | "NETWORK_ERROR" | "UNKNOWN";
    };

export type WorkerAmenitiesOverpassResponse =
  | { data: WorkerCategoryAmenityResult[] }
  | { error: string };

export type WaypointResponse =
  | { success: true; data: WaypointWithTravel[] }
  | {
      success: false;
      error: string;
      code: "AUTH_EXPIRED" | "NO_WAYPOINTS" | "NO_COORDINATES" | "NETWORK_ERROR" | "UNKNOWN";
    };

export type AmenityProgressMessage = {
  type: "FETCH_AMENITIES_PROGRESS";
  payload: {
    requestId?: string;
    category: string;
    status: "loading" | "done" | "error";
    error?: string;
  };
};
