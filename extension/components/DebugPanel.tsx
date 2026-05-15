import { useMemo, useState } from "react";
import type { ExtractionDiagnostics } from "../lib/extract";
import type { ListingData } from "../types/listing";

type Props = {
  listings: ListingData[];
  diagnostics?: ExtractionDiagnostics;
  onRefresh: () => void;
};

const FIELD_KEYS: Array<keyof ListingData> = [
  "address",
  "propertyType",
  "description",
  "lat",
  "lng",
  "mlsNumber",
];

const listingKey = (listing: ListingData) =>
  (listing.mlsNumber?.trim().toLowerCase() || listing.address.trim().toLowerCase());

const FALLBACK_DIAGNOSTICS: ExtractionDiagnostics = {
  pageType: "other",
  pathname: "/",
  refreshedAt: new Date(0).toISOString(),
  sourceCounts: {
    cardsMatched: 0,
    cardListings: 0,
    detailListings: 0,
    jsonLdListings: 0,
    inlineListings: 0,
    totalBeforeDedupe: 0,
    totalAfterDedupe: 0,
  },
  selectorSignals: {
    hasListingAddress: false,
    hasListingType: false,
    hasListingDescription: false,
    jsonLdScripts: 0,
    inlineScriptsScanned: 0,
  },
  geocoding: {
    attempted: 0,
    succeeded: 0,
    failed: 0,
    cachedHits: 0,
    cachedMisses: 0,
    inFlight: 0,
  },
  listingFieldSources: {},
};

export function DebugPanel({ listings, diagnostics, onRefresh }: Props) {
  const safeDiagnostics = diagnostics ?? FALLBACK_DIAGNOSTICS;
  const [expanded, setExpanded] = useState(true);
  const sortedListings = useMemo(
    () =>
      [...listings].sort((a, b) =>
        (a.address || "").localeCompare(b.address || ""),
      ),
    [listings],
  );
  const refreshedLabel = useMemo(() => {
    const refreshedDate = new Date(safeDiagnostics.refreshedAt);
    if (Number.isNaN(refreshedDate.getTime())) return "unknown";
    return refreshedDate.toLocaleTimeString();
  }, [safeDiagnostics.refreshedAt]);

  return (
    <div className="ps-wrap">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="ps-badge"
      >
        PS {sortedListings.length}
      </button>

      {expanded ? (
        <div className="ps-panel">
          <div className="ps-top">
            <div>
              <p>
                Extracted listings: <span>{sortedListings.length}</span>
              </p>
              <p className="ps-meta">
                {safeDiagnostics.pageType} page · updated {refreshedLabel}
              </p>
            </div>
            <button
              type="button"
              onClick={onRefresh}
              className="ps-refresh"
            >
              Refresh
            </button>
          </div>

          <div className="ps-diagnostics">
            <p className="ps-diag-title">Extraction diagnostics</p>
            <div className="ps-diag-grid">
              <span>cards matched</span>
              <span>{safeDiagnostics.sourceCounts.cardsMatched}</span>
              <span>from cards</span>
              <span>{safeDiagnostics.sourceCounts.cardListings}</span>
              <span>from detail</span>
              <span>{safeDiagnostics.sourceCounts.detailListings}</span>
              <span>from json-ld</span>
              <span>{safeDiagnostics.sourceCounts.jsonLdListings}</span>
              <span>from inline scripts</span>
              <span>{safeDiagnostics.sourceCounts.inlineListings}</span>
              <span>geocode attempted</span>
              <span>{safeDiagnostics.geocoding.attempted}</span>
              <span>geocode succeeded</span>
              <span>{safeDiagnostics.geocoding.succeeded}</span>
              <span>geocode failed</span>
              <span>{safeDiagnostics.geocoding.failed}</span>
              <span>geocode cache hits</span>
              <span>{safeDiagnostics.geocoding.cachedHits}</span>
              <span>geocode cache misses</span>
              <span>{safeDiagnostics.geocoding.cachedMisses}</span>
              <span>geocode in-flight</span>
              <span>{safeDiagnostics.geocoding.inFlight}</span>
            </div>
          </div>

          <div className="ps-list">
            {sortedListings.map((listing, index) => (
              <div
                key={`${listing.mlsNumber ?? "no-mls"}-${listing.address}-${index}`}
                className="ps-card"
              >
                <p className="ps-card-title">
                  Listing {index + 1}
                </p>
                <div className="ps-grid">
                  {FIELD_KEYS.map((field) => {
                    const value = listing[field];
                    const isNull = value == null;
                    const fieldSource =
                      safeDiagnostics.listingFieldSources[listingKey(listing)]?.[field] ??
                      ((field === "lat" || field === "lng") && isNull ? "unresolved" : "unknown source");
                    return (
                      <div key={field} className="ps-row">
                        <span className="ps-key">{field}</span>
                        <span className={isNull ? "ps-val ps-null" : "ps-val"}>
                          {isNull ? "null" : String(value)}
                          <span className="ps-source">{fieldSource}</span>
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
            {sortedListings.length === 0 ? (
              <div className="ps-empty">
                No listings extracted yet. Signals: address selector{" "}
                {safeDiagnostics.selectorSignals.hasListingAddress ? "found" : "missing"}, json-ld scripts{" "}
                {safeDiagnostics.selectorSignals.jsonLdScripts}, inline scripts scanned{" "}
                {safeDiagnostics.selectorSignals.inlineScriptsScanned}.
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

