import type { ListingData } from "../types/listing";
import type { ScoreResult } from "../types/score";

export type ExtensionMessage =
  | { type: "SCORE_LISTING"; payload: ListingData }
  | { type: "AUTH_TOKEN"; token: string }
  | { type: "GET_AUTH_STATUS" };

export type ScoreResponse =
  | { success: true; data: ScoreResult; cached: boolean }
  | {
      success: false;
      error: string;
      code: "AUTH_EXPIRED" | "RATE_LIMITED" | "NETWORK_ERROR" | "PROFILE_INCOMPLETE" | "UNKNOWN";
    };
