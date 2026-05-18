import { useMemo, useState } from "react";
import type { WaypointResponse } from "../lib/messages";
import type { WaypointWithTravel } from "../types/waypoint";

type Props = {
  lat: number | null;
  lng: number | null;
};

const formatDistance = (meters: number): string => {
  if (!Number.isFinite(meters)) return "n/a";
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
};

const formatDuration = (seconds: number): string => {
  if (!Number.isFinite(seconds)) return "n/a";
  if (seconds < 60) return `${Math.round(seconds)}s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(seconds / 3600);
  const remainder = Math.round((seconds % 3600) / 60);
  if (!remainder) return `${hours}h`;
  return `${hours}h ${remainder}m`;
};

const renderPriority = (priority: number): string => {
  const filled = Math.max(0, Math.min(5, priority));
  return "★".repeat(filled) + "☆".repeat(5 - filled);
};

export function WaypointDebugPanel({ lat, lng }: Props) {
  const [expanded, setExpanded] = useState(true);
  const [isFetching, setIsFetching] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [waypoints, setWaypoints] = useState<WaypointWithTravel[]>([]);

  const hasCoords = Number.isFinite(lat) && Number.isFinite(lng);

  const fetchWaypoints = () => {
    if (!hasCoords) {
      setErrorMessage("No coordinates available for this listing");
      return;
    }

    setIsFetching(true);
    setErrorMessage(null);
    setWaypoints([]);

    chrome.runtime.sendMessage(
      {
        type: "FETCH_WAYPOINTS",
        payload: { lat: lat as number, lng: lng as number },
      },
      (response?: WaypointResponse) => {
        setIsFetching(false);
        if (chrome.runtime.lastError) {
          setErrorMessage("Background worker unreachable");
          return;
        }

        if (!response) {
          setErrorMessage("No response from waypoint service");
          return;
        }

        if (!response.success) {
          setErrorMessage(response.error);
          return;
        }

        setWaypoints(response.data);
      },
    );
  };

  const listingLabel = useMemo(() => {
    if (!hasCoords) return "No listing coordinates";
    return `${(lat as number).toFixed(5)}, ${(lng as number).toFixed(5)}`;
  }, [hasCoords, lat, lng]);

  return (
    <div className="psw-wrap">
      <button type="button" onClick={() => setExpanded((prev) => !prev)} className="psw-badge">
        {"📍"} {waypoints.length}
      </button>

      {expanded ? (
        <div className="psw-panel">
          <div className="psw-header">
            <div>
              <p className="psw-title">Waypoint Distances</p>
              <p className="psw-subtitle">{listingLabel}</p>
            </div>
            <button
              type="button"
              className="psw-fetch"
              disabled={!hasCoords || isFetching}
              onClick={fetchWaypoints}
              title={!hasCoords ? "No coordinates available" : "Fetch waypoint distances"}
            >
              {isFetching ? "Fetching..." : "Fetch"}
            </button>
          </div>

          {errorMessage ? <p className="psw-error">{errorMessage}</p> : null}

          <div className="psw-results">
            {waypoints.length === 0 && !isFetching && !errorMessage ? (
              <p className="psw-empty">Click &quot;Fetch&quot; to load waypoints and commute distances.</p>
            ) : null}

            {waypoints.map((wp) => (
              <div className="psw-card" key={wp.id}>
                <div className="psw-card-header">
                  <span className="psw-stars">{renderPriority(wp.priority)}</span>
                  <span className="psw-label">{wp.label}</span>
                  <span className="psw-type">{wp.place_type}</span>
                </div>
                {wp.driving ? (
                  <p className="psw-meta">
                    {"🚗"} {formatDistance(wp.driving.distanceM)} &middot; {formatDuration(wp.driving.durationS)} driving
                  </p>
                ) : (
                  <p className="psw-warn">{"⚠"} OSRM failed &mdash; straight line only</p>
                )}
                <p className="psw-meta">
                  {"📏"} {formatDistance(wp.straightLineDistanceM)} straight line
                </p>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
