import { useMemo } from "react";
import type { ListingData } from "../../types/listing";
import type { ExtractionDiagnostics } from "../../lib/extract";
import { FIELD_KEYS, listingKey } from "./constants";

interface DevPanelProps {
  listings: ListingData[];
  diagnostics: ExtractionDiagnostics;
  onRefresh: () => void;
}

export function DevPanel({ listings, diagnostics, onRefresh }: DevPanelProps) {
  const refreshedLabel = useMemo(() => {
    const d = new Date(diagnostics.refreshedAt);
    return Number.isNaN(d.getTime()) ? "unknown" : d.toLocaleTimeString();
  }, [diagnostics.refreshedAt]);

  const sorted = useMemo(
    () => [...listings].sort((a, b) => (a.address || "").localeCompare(b.address || "")),
    [listings],
  );

  return (
    <div className="sb-dev">
      <div className="sb-dev-block">
        <div className="sb-dev-block-header">
          <span className="sb-dev-block-title">Extraction</span>
          <button type="button" className="sb-dev-refresh" onClick={onRefresh}>Refresh</button>
        </div>
        <div className="sb-dev-grid">
          <span>page type</span><span>{diagnostics.pageType}</span>
          <span>pathname</span><span className="sb-dev-mono">{diagnostics.pathname}</span>
          <span>last refresh</span><span>{refreshedLabel}</span>
        </div>
      </div>

      <div className="sb-dev-block">
        <span className="sb-dev-block-title">Source Counts</span>
        <div className="sb-dev-grid">
          <span>cards matched</span><span>{diagnostics.sourceCounts.cardsMatched}</span>
          <span>from cards</span><span>{diagnostics.sourceCounts.cardListings}</span>
          <span>from detail</span><span>{diagnostics.sourceCounts.detailListings}</span>
          <span>from json-ld</span><span>{diagnostics.sourceCounts.jsonLdListings}</span>
          <span>from inline</span><span>{diagnostics.sourceCounts.inlineListings}</span>
          <span>before dedupe</span><span>{diagnostics.sourceCounts.totalBeforeDedupe}</span>
          <span>after dedupe</span><span>{diagnostics.sourceCounts.totalAfterDedupe}</span>
        </div>
      </div>

      <div className="sb-dev-block">
        <span className="sb-dev-block-title">Geocoding</span>
        <div className="sb-dev-grid">
          <span>attempted</span><span>{diagnostics.geocoding.attempted}</span>
          <span>succeeded</span><span>{diagnostics.geocoding.succeeded}</span>
          <span>failed</span><span>{diagnostics.geocoding.failed}</span>
          <span>cache hits</span><span>{diagnostics.geocoding.cachedHits}</span>
          <span>cache misses</span><span>{diagnostics.geocoding.cachedMisses}</span>
          <span>in-flight</span><span>{diagnostics.geocoding.inFlight}</span>
        </div>
      </div>

      <div className="sb-dev-block">
        <span className="sb-dev-block-title">Selector Signals</span>
        <div className="sb-dev-grid">
          <span>address selector</span><span>{diagnostics.selectorSignals.hasListingAddress ? "found" : "missing"}</span>
          <span>type selector</span><span>{diagnostics.selectorSignals.hasListingType ? "found" : "missing"}</span>
          <span>description</span><span>{diagnostics.selectorSignals.hasListingDescription ? "found" : "missing"}</span>
          <span>json-ld scripts</span><span>{diagnostics.selectorSignals.jsonLdScripts}</span>
          <span>inline scanned</span><span>{diagnostics.selectorSignals.inlineScriptsScanned}</span>
        </div>
      </div>

      <div className="sb-dev-block">
        <span className="sb-dev-block-title">Listings ({sorted.length})</span>
        {sorted.length === 0 ? (
          <p className="sb-muted" style={{ fontSize: 11 }}>No listings extracted</p>
        ) : (
          sorted.map((listing, idx) => (
            <div key={`${listing.mlsNumber ?? "no-mls"}-${listing.address}-${idx}`} className="sb-dev-listing">
              <span className="sb-dev-listing-title">Listing {idx + 1}</span>
              <div className="sb-dev-field-grid">
                {FIELD_KEYS.map((field) => {
                  const value = listing[field];
                  const isNull = value == null;
                  const source =
                    diagnostics.listingFieldSources[listingKey(listing)]?.[field] ??
                    ((field === "lat" || field === "lng") && isNull ? "unresolved" : "unknown");
                  return (
                    <div key={field} className="sb-dev-field-row">
                      <span className="sb-dev-field-key">{field}</span>
                      <span className={isNull ? "sb-dev-field-val sb-dev-null" : "sb-dev-field-val"}>
                        {isNull ? "null" : String(value)}
                        <span className="sb-dev-field-source">{source}</span>
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
