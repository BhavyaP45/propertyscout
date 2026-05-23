import type { ListingData } from "../../types/listing";

export interface SidebarProps {
  listingData: ListingData;
  listings: ListingData[];
  diagnostics: import("../../lib/extract").ExtractionDiagnostics;
  onRefresh: () => void;
}

export type ScoreState = "idle" | "loading" | "error" | "auth_expired" | "rate_limited" | "profile_incomplete";

export const FIELD_KEYS: Array<keyof ListingData> = [
  "address",
  "propertyType",
  "description",
  "lat",
  "lng",
  "mlsNumber",
];

export const formatDuration = (seconds: number): string => {
  if (!Number.isFinite(seconds)) return "n/a";
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  if (!remainder) return `${hours}h`;
  return `${hours}h ${remainder}m`;
};

export const formatDistance = (meters: number): string => {
  if (!Number.isFinite(meters)) return "n/a";
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
};

export const PLACE_TYPE_LABELS: Record<string, string> = {
  work: "Work",
  school: "School",
  medical: "Medical",
  family: "Family",
  other: "Other",
};

export const STATE_LABELS: Record<ScoreState, string> = {
  idle: "Score This Listing",
  loading: "Scoring...",
  error: "Retry Score",
  auth_expired: "Sign in to score",
  rate_limited: "Daily limit reached",
  profile_incomplete: "Complete profile first",
};

export const listingKey = (listing: ListingData) =>
  listing.mlsNumber?.trim().toLowerCase() || listing.address.trim().toLowerCase();
