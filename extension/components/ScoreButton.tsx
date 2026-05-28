import { useState } from "react";
import type { ScoreResponse } from "../lib/messages";
import type { ListingData } from "../types/listing";
import type { ScoreResult } from "../types/score";

type ButtonState = "idle" | "loading" | "error" | "auth_expired" | "rate_limited" | "profile_incomplete";

interface ScoreButtonProps {
  listingData: ListingData;
  onScored: (result: ScoreResult, cached: boolean) => void;
  onError: (error: string, code: string) => void;
}

const STATE_LABELS: Record<ButtonState, string> = {
  idle: "Score This",
  loading: "Scoring...",
  error: "Retry",
  auth_expired: "Sign in to score",
  rate_limited: "Daily limit reached",
  profile_incomplete: "Complete profile",
};

export function ScoreButton({ listingData, onScored, onError }: ScoreButtonProps) {
  const [state, setState] = useState<ButtonState>("idle");

  const hasCoords = Number.isFinite(listingData.lat) && Number.isFinite(listingData.lng);
  const isLoading = state === "loading";
  const canClick = hasCoords && (state === "idle" || state === "error");

  const handleClick = () => {
    if (!canClick) return;

    setState("loading");

    chrome.runtime.sendMessage(
      { type: "SCORE_LISTING", payload: listingData },
      (response?: ScoreResponse) => {
        if (chrome.runtime.lastError) {
          setState("error");
          onError("Background worker unreachable", "UNKNOWN");
          return;
        }

        if (!response) {
          setState("error");
          onError("No response from scoring service", "UNKNOWN");
          return;
        }

        if (!response.success) {
          const codeToState: Record<string, ButtonState> = {
            AUTH_EXPIRED: "auth_expired",
            RATE_LIMITED: "rate_limited",
            PROFILE_INCOMPLETE: "profile_incomplete",
          };
          setState(codeToState[response.code] ?? "error");
          onError(response.error, response.code);
          return;
        }

        setState("idle");
        onScored(response.data, response.cached);
      },
    );
  };

  return (
    <button
      type="button"
      className={`pss-btn ${isLoading ? "pss-btn-loading" : ""}`}
      disabled={!canClick || isLoading}
      onClick={handleClick}
      title={!hasCoords ? "No coordinates available" : STATE_LABELS[state]}
    >
      {STATE_LABELS[state]}
    </button>
  );
}
