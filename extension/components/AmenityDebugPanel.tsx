import { useEffect, useMemo, useRef, useState } from "react";
import type { AmenityProgressMessage, AmenityResponse } from "../lib/messages";
import type { CategoryAmenityResult, TravelMode } from "../types/amenity";

type Props = {
  lat: number | null;
  lng: number | null;
};

type CategoryStatus = "idle" | "loading" | "done" | "error";

const MODE_OPTIONS: Array<{ value: TravelMode; label: string }> = [
  { value: "driving", label: "Drive" },
  { value: "foot", label: "Walk" },
  { value: "bicycle", label: "Cycle" },
];

const formatDistance = (meters: number): string => {
  if (!Number.isFinite(meters)) return "n/a";
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
};

const formatDuration = (seconds: number): string => {
  if (!Number.isFinite(seconds)) return "n/a";
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) {
    return `${minutes} min`;
  }
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  if (!remainder) {
    return `${hours} hr`;
  }
  return `${hours} hr ${remainder} min`;
};

export function AmenityDebugPanel({ lat, lng }: Props) {
  const [expanded, setExpanded] = useState(true);
  const [isFetching, setIsFetching] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [results, setResults] = useState<CategoryAmenityResult[]>([]);
  const [travelMode, setTravelMode] = useState<TravelMode>("driving");
  const [categoryExpanded, setCategoryExpanded] = useState<Record<string, boolean>>({});
  const [selectedAmenityIndex, setSelectedAmenityIndex] = useState<Record<string, number>>({});
  const [categoryStatuses, setCategoryStatuses] = useState<Record<string, CategoryStatus>>({});
  const [categoryErrors, setCategoryErrors] = useState<Record<string, string | undefined>>({});
  const requestIdRef = useRef<string | null>(null);

  const hasCoords = Number.isFinite(lat) && Number.isFinite(lng);

  useEffect(() => {
    const listener = (message: unknown) => {
      const typedMessage = message as AmenityProgressMessage;
      if (typedMessage?.type !== "FETCH_AMENITIES_PROGRESS") {
        return;
      }

      const payload = typedMessage.payload;
      if (payload.requestId && payload.requestId !== requestIdRef.current) {
        return;
      }

      setCategoryStatuses((prev) => ({
        ...prev,
        [payload.category]: payload.status,
      }));
      if (payload.error) {
        setCategoryErrors((prev) => ({
          ...prev,
          [payload.category]: payload.error,
        }));
      }
    };

    chrome.runtime.onMessage.addListener(listener);
    return () => {
      chrome.runtime.onMessage.removeListener(listener);
    };
  }, []);

  const fetchAmenities = () => {
    if (!hasCoords) {
      setErrorMessage("No coordinates available for this listing");
      return;
    }

    const requestId =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    requestIdRef.current = requestId;
    setIsFetching(true);
    setErrorMessage(null);
    setResults([]);
    setCategoryStatuses({});
    setCategoryErrors({});
    setSelectedAmenityIndex({});
    setCategoryExpanded({});

    chrome.runtime.sendMessage(
      {
        type: "FETCH_AMENITIES",
        payload: { lat: lat as number, lng: lng as number, requestId },
      },
      (response?: AmenityResponse) => {
        setIsFetching(false);
        if (chrome.runtime.lastError) {
          setErrorMessage("Background worker unreachable");
          return;
        }

        if (!response) {
          setErrorMessage("No response from amenity service");
          return;
        }

        if (!response.success) {
          setErrorMessage(response.error);
          return;
        }

        setResults(response.data);
        setCategoryStatuses((prev) => {
          const next = { ...prev };
          for (const category of response.data) {
            next[category.category] = next[category.category] === "error" ? "error" : "done";
          }
          return next;
        });
        setCategoryExpanded(
          Object.fromEntries(response.data.map((result) => [result.category, true])) as Record<string, boolean>,
        );
      },
    );
  };

  const listingLabel = useMemo(() => {
    if (!hasCoords) {
      return "No listing coordinates";
    }
    return `${(lat as number).toFixed(5)}, ${(lng as number).toFixed(5)}`;
  }, [hasCoords, lat, lng]);

  return (
    <div className="psa-wrap">
      <button type="button" onClick={() => setExpanded((prev) => !prev)} className="psa-badge">
        🏪 {results.length}
      </button>

      {expanded ? (
        <div className="psa-panel">
          <div className="psa-header">
            <div>
              <p className="psa-title">Amenity Debug</p>
              <p className="psa-subtitle">{listingLabel}</p>
            </div>
            <button
              type="button"
              className="psa-fetch"
              disabled={!hasCoords || isFetching}
              onClick={fetchAmenities}
              title={!hasCoords ? "No coordinates available" : "Fetch nearby amenities"}
            >
              {isFetching ? "Fetching..." : "Fetch Amenities"}
            </button>
          </div>

          <fieldset className="psa-mode-group">
            <legend className="psa-legend">Travel mode</legend>
            <div className="psa-mode-row">
              {MODE_OPTIONS.map((option) => (
                <label key={option.value} className="psa-mode-option">
                  <input
                    type="radio"
                    name="amenity-travel-mode"
                    value={option.value}
                    checked={travelMode === option.value}
                    onChange={() => setTravelMode(option.value)}
                  />
                  <span>{option.label}</span>
                </label>
              ))}
            </div>
          </fieldset>

          {errorMessage ? <p className="psa-error">{errorMessage}</p> : null}

          <div className="psa-results">
            {results.length === 0 && !isFetching ? (
              <p className="psa-empty">Click "Fetch Amenities" to run Overpass + OSRM debug lookup.</p>
            ) : null}

            {results.map((categoryResult) => {
              const isSectionExpanded = categoryExpanded[categoryResult.category] ?? true;
              const status = categoryStatuses[categoryResult.category] ?? "idle";
              const statusError = categoryErrors[categoryResult.category];
              const categoryQueryError =
                categoryResult.status === "error" ? categoryResult.error ?? "Query failed" : undefined;
              const renderedError = statusError ?? categoryQueryError;
              const selectedIndex = selectedAmenityIndex[categoryResult.category] ?? 0;
              const selectedAmenity = categoryResult.amenities[selectedIndex] ?? categoryResult.amenities[0];
              const travel = selectedAmenity?.travelTimes[travelMode] ?? null;
              const noResultsMessage = `No ${categoryResult.label} found within ${categoryResult.searchRadiusM}m`;
              const resultCountLabel =
                categoryResult.status === "error" || status === "error"
                  ? "query failed"
                  : `${categoryResult.amenities.length} found`;

              return (
                <section className="psa-category" key={categoryResult.category}>
                  <button
                    type="button"
                    className="psa-category-toggle"
                    onClick={() =>
                      setCategoryExpanded((prev) => ({
                        ...prev,
                        [categoryResult.category]: !isSectionExpanded,
                      }))
                    }
                  >
                    <span>
                      {isSectionExpanded ? "▾" : "▸"} {categoryResult.label} ({resultCountLabel})
                    </span>
                    <span className="psa-status">
                      {status === "loading" ? "Loading..." : status === "error" ? "Error" : null}
                    </span>
                  </button>

                  {isSectionExpanded ? (
                    <div className="psa-category-body">
                      {status === "loading" ? <p className="psa-meta">Fetching category data...</p> : null}
                      {renderedError ? <p className="psa-error">Query failed: {renderedError}</p> : null}

                      {renderedError ? null : categoryResult.amenities.length > 0 ? (
                        <>
                          <label className="psa-select-label">
                            Closest amenities
                            <select
                              className="psa-select"
                              value={selectedIndex}
                              onChange={(event) =>
                                setSelectedAmenityIndex((prev) => ({
                                  ...prev,
                                  [categoryResult.category]: Number(event.target.value),
                                }))
                              }
                            >
                              {categoryResult.amenities.map((amenity, index) => (
                                <option key={`${amenity.name}-${index}`} value={index}>
                                  {amenity.name}
                                </option>
                              ))}
                            </select>
                          </label>

                          {selectedAmenity ? (
                            <div className="psa-amenity-details">
                              <p className="psa-name">{selectedAmenity.name}</p>
                              <p className="psa-meta">
                                Straight-line: {formatDistance(selectedAmenity.straightLineDistanceM)}
                              </p>
                              <p className="psa-meta">
                                {travel
                                  ? `${formatDuration(travel.durationS)} ${travelMode} (${formatDistance(travel.distanceM)})`
                                  : `No ${travelMode} route available`}
                              </p>
                            </div>
                          ) : null}
                        </>
                      ) : (
                        <p className="psa-empty">{noResultsMessage}</p>
                      )}
                    </div>
                  ) : null}
                </section>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}
