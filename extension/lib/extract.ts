import type { ListingData } from "../types/listing";

const CARD_SELECTORS = [
  '[data-testid="listing-card"]',
  '[data-cy="property-card"]',
  'article[class*="listingCard"]',
  'article[class*="PropertyCard"]',
].join(",");

const DETAIL_ADDRESS_SELECTORS = [
  '[data-testid="listing-address"]',
  '[data-testid*="address"]',
  'h1[class*="address"]',
  "h1",
];

const DETAIL_TYPE_SELECTORS = [
  '[data-testid="listing-type"]',
  '[data-testid*="property-type"]',
  '[class*="propertyType"]',
  '[class*="PropertyType"]',
  '[class*="buildingType"]',
];

const DETAIL_DESCRIPTION_SELECTORS = [
  '[data-testid="listing-description"]',
  '[data-testid*="description"]',
  '[class*="remarks"]',
  '[class*="Remarks"]',
  '[class*="publicRemarks"]',
  '[class*="PublicRemarks"]',
  '[class*="listingDescription"]',
  '[class*="ListingDescription"]',
  '[id*="remarks"]',
  '[id*="description"]',
];

const DEFAULT_GEOCODER_URL = "https://photon.komoot.io/api";
const GEOCODER_URL = import.meta.env.WXT_PUBLIC_GEOCODER_URL ?? DEFAULT_GEOCODER_URL;
const GEOCODER_REQUEST_GAP_MS = 1200;

export type ListingListener = (listings: ListingData[]) => void;
export type ListingField = keyof ListingData;
export type ListingSource = "card" | "detail" | "jsonld" | "inline";
export type FieldSources = Partial<Record<ListingField, string>>;
export type ListingFieldSourcesByKey = Record<string, FieldSources>;

export type CandidateListing = {
  listing: ListingData;
  source: ListingSource;
  fieldSources: FieldSources;
};

export type ExtractionDiagnostics = {
  pageType: "search" | "detail" | "other";
  pathname: string;
  refreshedAt: string;
  sourceCounts: {
    cardsMatched: number;
    cardListings: number;
    detailListings: number;
    jsonLdListings: number;
    inlineListings: number;
    totalBeforeDedupe: number;
    totalAfterDedupe: number;
  };
  selectorSignals: {
    hasListingAddress: boolean;
    hasListingType: boolean;
    hasListingDescription: boolean;
    jsonLdScripts: number;
    inlineScriptsScanned: number;
  };
  geocoding: {
    attempted: number;
    succeeded: number;
    failed: number;
    cachedHits: number;
    cachedMisses: number;
    inFlight: number;
  };
  listingFieldSources: ListingFieldSourcesByKey;
};

export type ExtractionResult = {
  candidates: CandidateListing[];
  pageType: "search" | "detail" | "other";
  sourceCounts: ExtractionDiagnostics["sourceCounts"];
  selectorSignals: ExtractionDiagnostics["selectorSignals"];
};

const EMPTY_DIAGNOSTICS: ExtractionDiagnostics = {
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

export const SOURCE_PRIORITY: Record<ListingSource, number> = {
  detail: 4,
  inline: 3,
  jsonld: 2,
  card: 1,
};

// ---------------------------------------------------------------------------
// Abstract base class — shared extraction infrastructure
// ---------------------------------------------------------------------------

export abstract class ListingExtractor {
  private readonly listings = new Map<string, ListingData>();
  private readonly listeners = new Set<ListingListener>();
  private readonly geocodeCache = new Map<string, { lat: number; lng: number } | null>();
  private diagnostics: ExtractionDiagnostics = EMPTY_DIAGNOSTICS;
  private geocodeQueue: Promise<void> = Promise.resolve();
  private lastGeocodeAt = 0;
  private refreshGeneration = 0;
  private started = false;

  protected abstract extractFromDom(): ExtractionResult;

  start(): void {
    if (this.started) return;
    this.started = true;
    this.refreshFromDomWithDiagnostics();
  }

  subscribe(listener: ListingListener): () => void {
    this.listeners.add(listener);
    listener(this.getListings());
    return () => this.listeners.delete(listener);
  }

  getListings(): ListingData[] {
    return [...this.listings.values()];
  }

  getDiagnostics(): ExtractionDiagnostics {
    return this.diagnostics;
  }

  refreshFromDom(): ListingData[] {
    return this.refreshFromDomWithDiagnostics().listings;
  }

  refreshFromDomWithDiagnostics(): {
    listings: ListingData[];
    diagnostics: ExtractionDiagnostics;
  } {
    const extraction = this.extractFromDom();
    const mergedResult = mergeCandidates(extraction.candidates);

    this.diagnostics = {
      pageType: extraction.pageType,
      pathname: window.location.pathname,
      refreshedAt: new Date().toISOString(),
      sourceCounts: extraction.sourceCounts,
      selectorSignals: extraction.selectorSignals,
      geocoding: {
        attempted: 0,
        succeeded: 0,
        failed: 0,
        cachedHits: 0,
        cachedMisses: 0,
        inFlight: 0,
      },
      listingFieldSources: mergedResult.fieldSources,
    };

    this.refreshGeneration += 1;
    this.listings.clear();

    for (const listing of mergedResult.listings) {
      const key = listingKey(listing);
      if (!key) continue;
      this.listings.set(key, listing);
    }

    const snapshot = this.getListings();
    this.notifyListeners(snapshot);
    this.ensureGeocodedListings(snapshot, this.refreshGeneration);
    return { listings: snapshot, diagnostics: this.diagnostics };
  }

  private notifyListeners(snapshot = this.getListings()): void {
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }

  private ensureGeocodedListings(listings: ListingData[], generation: number): void {
    for (const listing of listings) {
      if (listing.lat != null && listing.lng != null) continue;
      const normalizedAddress = listing.address.trim();
      if (!normalizedAddress) continue;
      const key = listingKey(listing);
      if (!key) continue;

      this.geocodeQueue = this.geocodeQueue
        .then(() => this.geocodeListing({ key, address: normalizedAddress, generation }))
        .catch((error) => {
          console.warn("[PropertyScout] Geocode queue error", error);
        });
    }
  }

  private async geocodeListing(args: { key: string; address: string; generation: number }): Promise<void> {
    const { key, address, generation } = args;
    if (generation !== this.refreshGeneration) return;

    this.diagnostics.geocoding.inFlight += 1;
    this.notifyListeners();
    try {
      const cached = this.geocodeCache.get(address);
      if (cached !== undefined) {
        if (cached) {
          this.diagnostics.geocoding.cachedHits += 1;
          this.applyGeocodeResult(key, cached.lat, cached.lng, "open-geocoder cache");
        } else {
          this.diagnostics.geocoding.cachedMisses += 1;
          this.diagnostics.geocoding.failed += 1;
          this.markGeocodeUnresolved(key);
        }
        return;
      }

      this.diagnostics.geocoding.attempted += 1;
      let result: { lat: number; lng: number } | null = null;
      try {
        result = await this.geocodeAddress(address);
      } catch {
        result = null;
      }
      this.geocodeCache.set(address, result);

      if (generation !== this.refreshGeneration) return;
      if (!result) {
        this.diagnostics.geocoding.failed += 1;
        this.markGeocodeUnresolved(key);
        return;
      }

      this.diagnostics.geocoding.succeeded += 1;
      this.applyGeocodeResult(key, result.lat, result.lng, "open-geocoder");
    } finally {
      this.diagnostics.geocoding.inFlight = Math.max(0, this.diagnostics.geocoding.inFlight - 1);
      this.notifyListeners();
    }
  }

  private applyGeocodeResult(key: string, lat: number, lng: number, source: string): void {
    const listing = this.listings.get(key);
    if (!listing) return;
    if (listing.lat != null && listing.lng != null) return;

    this.listings.set(key, {
      ...listing,
      lat,
      lng,
    });
    const fieldSources = this.diagnostics.listingFieldSources[key] ?? {};
    fieldSources.lat = source;
    fieldSources.lng = source;
    this.diagnostics.listingFieldSources[key] = fieldSources;
    this.notifyListeners();
  }

  private markGeocodeUnresolved(key: string): void {
    const listing = this.listings.get(key);
    if (!listing) return;
    if (listing.lat != null || listing.lng != null) return;

    const fieldSources = this.diagnostics.listingFieldSources[key] ?? {};
    if (!fieldSources.lat) fieldSources.lat = "unresolved";
    if (!fieldSources.lng) fieldSources.lng = "unresolved";
    this.diagnostics.listingFieldSources[key] = fieldSources;
  }

  private async geocodeAddress(address: string): Promise<{ lat: number; lng: number } | null> {
    const waitMs = Math.max(0, GEOCODER_REQUEST_GAP_MS - (Date.now() - this.lastGeocodeAt));
    if (waitMs > 0) {
      await sleep(waitMs);
    }

    const addressCandidates = [address, normalizeAddressForGeocodeRetry(address)];
    const provider = detectGeocoderProvider(GEOCODER_URL);
    for (const candidate of addressCandidates) {
      const geocodeUrl = new URL(GEOCODER_URL);
      geocodeUrl.searchParams.set("q", candidate);
      geocodeUrl.searchParams.set("limit", "1");
      if (provider === "nominatim") {
        geocodeUrl.searchParams.set("format", "json");
        geocodeUrl.searchParams.set("addressdetails", "0");
        geocodeUrl.searchParams.set("countrycodes", "ca");
      }

      this.lastGeocodeAt = Date.now();
      const response = await fetch(geocodeUrl.toString(), {
        method: "GET",
        headers: {
          Accept: "application/json",
        },
      });
      if (!response.ok) {
        continue;
      }

      const payload = (await response.json()) as unknown;
      const coords = parseGeocodeResponse(payload, provider);
      if (!coords) continue;
      const lat = toNumberValue(coords.lat);
      const lng = toNumberValue(coords.lng);
      if (lat == null || lng == null) continue;
      return { lat, lng };
    }

    return null;
  }
}

// ---------------------------------------------------------------------------
// Realtor.ca extractor
// ---------------------------------------------------------------------------

export class RealtorListingExtractor extends ListingExtractor {
  protected extractFromDom(): ExtractionResult {
    const cards = [...document.querySelectorAll(CARD_SELECTORS)] as HTMLElement[];
    const candidates: CandidateListing[] = [];
    let cardListings = 0;

    for (const card of cards) {
      const candidate = listingFromCard(card);
      if (candidate) {
        candidates.push(candidate);
        cardListings += 1;
      }
    }

    const detailCandidate = listingFromRealtorDetailPage();
    if (detailCandidate) {
      candidates.push(detailCandidate);
    }

    const jsonLdCandidates = listingsFromJsonLd();
    candidates.push(...jsonLdCandidates);

    const inlineScriptResult = listingsFromRealtorInlineScripts();
    candidates.push(...inlineScriptResult.listings);

    const isDetailPage = window.location.pathname.startsWith("/real-estate/");
    const pageType: ExtractionDiagnostics["pageType"] = isDetailPage
      ? "detail"
      : cards.length > 0
        ? "search"
        : "other";

  // A detail page is always one listing. If deduplication produced multiple
  // (e.g., different MLS keys across sources), collapse to the best one.
  const finalListings =
    isDetailPage && mergedResult.listings.length > 1
      ? [pickBestListing(mergedResult.listings)]
      : mergedResult.listings;

  // A detail page is always one listing. If deduplication produced multiple
  // (e.g., different MLS keys across sources), collapse to the best one.
  const finalListings =
    isDetailPage && mergedResult.listings.length > 1
      ? [pickBestListing(mergedResult.listings)]
      : mergedResult.listings;

  return {
    listings: finalListings,
    diagnostics: {
      pageType,
      sourceCounts: {
        cardsMatched: cards.length,
        cardListings,
        detailListings: detailCandidate ? 1 : 0,
        jsonLdListings: jsonLdCandidates.length,
        inlineListings: inlineScriptResult.listings.length,
        totalBeforeDedupe: candidates.length,
        totalAfterDedupe: finalListings.length,
      },
      selectorSignals: {
        hasListingAddress: !!document.querySelector('[data-testid*="address"]'),
        hasListingType: !!document.querySelector('[data-testid*="type"]'),
        hasListingDescription: !!document.querySelector('[data-testid*="description"]'),
        jsonLdScripts: document.querySelectorAll('script[type="application/ld+json"]').length,
        inlineScriptsScanned: inlineScriptResult.scriptsScanned,
      },
    };
  }
}

// ---------------------------------------------------------------------------
// Realtor.ca-specific extraction functions
// ---------------------------------------------------------------------------

function listingFromCard(card: HTMLElement): CandidateListing | null {
  const address = firstText(card, [
    '[data-testid="listing-address"]',
    '[data-testid*="address"]',
    "h2",
    "h3",
  ]);
  if (!address) return null;

  const listing: ListingData = {
    address: normalizeAddress({ streetAddress: address }) || address,
    propertyType: firstText(card, ['[data-testid="listing-type"]', '[data-testid*="property-type"]']),
    description: firstText(card, ['[data-testid="listing-description"]', '[data-testid*="description"]']),
    lat: null,
    lng: null,
    mlsNumber: sanitizeMlsNumber(
      card.getAttribute("data-mls-number") || extractMlsNumber(card.textContent ?? ""),
    ),
  };

  return {
    listing,
    source: "card",
    fieldSources: {
      address: "card selector",
      propertyType: listing.propertyType ? "card selector" : undefined,
      description: listing.description ? "card selector" : undefined,
      mlsNumber: listing.mlsNumber ? "card text" : undefined,
    },
  };
}

function listingFromRealtorDetailPage(): CandidateListing | null {
  if (!window.location.pathname.startsWith("/real-estate/")) return null;

  const facts = extractLabeledValues(document);
  const addressRaw = firstText(document, DETAIL_ADDRESS_SELECTORS);
  const address = normalizeAddress({ streetAddress: addressRaw ?? "" });
  if (!address) return null;

  const propertyTypeRaw =
    firstText(document, DETAIL_TYPE_SELECTORS) ||
    factFirst(facts, ["property type", "type", "style"]);
  const buildingTypeRaw = factFirst(facts, ["building type"]);
  const propertyType = combinePropertyAndBuildingType(propertyTypeRaw, buildingTypeRaw);

  const description =
    firstDescriptionFromSelectors(document) ||
    factFirst(facts, ["public remarks", "description", "remarks"]);

  const mlsNumber = sanitizeMlsNumber(
    firstText(document, ['[data-testid*="mls"]', '[class*="mls"]']) ||
      factFirst(facts, ["mls", "mls number", "mls® number", "reference number"]) ||
      extractMlsNumber(document.body.textContent ?? ""),
  );

  const lat = firstNumericText(document, [
    'meta[property="place:location:latitude"]',
    'meta[name="place:location:latitude"]',
  ]);
  const lng = firstNumericText(document, [
    'meta[property="place:location:longitude"]',
    'meta[name="place:location:longitude"]',
  ]);

  return {
    listing: {
      address,
      propertyType: propertyType || null,
      description: description || null,
      lat,
      lng,
      mlsNumber,
    },
    source: "detail",
    fieldSources: {
      address: "detail selector",
      propertyType: propertyType ? "detail facts/selectors" : undefined,
      description: description ? "detail description block" : undefined,
      lat: lat != null ? "detail meta" : undefined,
      lng: lng != null ? "detail meta" : undefined,
      mlsNumber: mlsNumber ? "detail facts/text" : undefined,
    },
  };
}

function listingsFromRealtorInlineScripts(): { listings: CandidateListing[]; scriptsScanned: number } {
  const listings: CandidateListing[] = [];
  const scripts = [...document.querySelectorAll("script")];

  for (const script of scripts) {
    const text = script.textContent;
    if (!text || text.length < 200) continue;
    const normalizedText = decodeJsString(text);

    const rawAddressText =
      firstMatch(normalizedText, /"AddressText"\s*:\s*"([^"]+)"/) ||
      firstMatch(normalizedText, /"streetAddress"\s*:\s*"([^"]+)"/i);
    const address = parseAddressText(rawAddressText);
    const propertyTypeRaw =
      firstMatch(normalizedText, /"PropertyType"\s*:\s*"([^"]+)"/i) ||
      firstMatch(normalizedText, /"Type"\s*:\s*"([^"]+)"/) ||
      "";
    const buildingTypeRaw =
      firstMatch(normalizedText, /"BuildingType"\s*:\s*"([^"]+)"/i) ||
      firstMatch(normalizedText, /"Building"\s*:\s*\{[^}]*"Type"\s*:\s*"([^"]+)"/i) ||
      "";
    const propertyType = combinePropertyAndBuildingType(propertyTypeRaw, buildingTypeRaw) || null;
    const description =
      firstMatch(normalizedText, /"PublicRemarks"\s*:\s*"([^"]{20,})"/i) ||
      firstMatch(normalizedText, /"Description"\s*:\s*"([^"]{20,})"/i) ||
      null;
    const mlsNumber = sanitizeMlsNumber(
      firstMatch(normalizedText, /"MlsNumber"\s*:\s*"([^"]+)"/i) ||
        firstMatch(normalizedText, /"ReferenceNumber"\s*:\s*"([^"]+)"/i) ||
        firstMatch(normalizedText, /"Id"\s*:\s*"([A-Za-z0-9-]{6,})"/),
    );
    const lat = toNumberValue(
      firstMatch(normalizedText, /"Latitude"\s*:\s*"?(?<lat>-?\d+(?:\.\d+)?)"?/i) ||
        firstMatch(normalizedText, /"lat"\s*:\s*"?(?<lat>-?\d+(?:\.\d+)?)"?/i),
    );
    const lng = toNumberValue(
      firstMatch(normalizedText, /"Longitude"\s*:\s*"?(?<lng>-?\d+(?:\.\d+)?)"?/i) ||
        firstMatch(normalizedText, /"lng"\s*:\s*"?(?<lng>-?\d+(?:\.\d+)?)"?/i),
    );

    if (!address && !mlsNumber) continue;
    listings.push({
      listing: {
        address,
        propertyType,
        description,
        lat,
        lng,
        mlsNumber,
      },
      source: "inline",
      fieldSources: {
        address: address ? "inline script AddressText" : undefined,
        propertyType: propertyType ? "inline script type key" : undefined,
        description: description ? "inline script remarks" : undefined,
        lat: lat != null ? "inline script coordinates" : undefined,
        lng: lng != null ? "inline script coordinates" : undefined,
        mlsNumber: mlsNumber ? "inline script listing id" : undefined,
      },
    });
  }

  for (const script of scripts) {
    const text = script.textContent;
    if (!text) continue;
    const lmMatch = text.match(
      /new\s+ListingModel\(\s*'([^']*)'\s*,\s*'([^']*)'\s*,\s*'([^']*)'\s*,\s*'([^']*)'\s*,\s*'([^']*)'\s*,\s*'([^']*)'/,
    );
    if (!lmMatch) continue;
    const lmMls = sanitizeMlsNumber(lmMatch[3]);
    const lmLat = toNumberValue(lmMatch[5]);
    const lmLng = toNumberValue(lmMatch[6]);
    if (!lmMls && lmLat == null) continue;

    const existingIdx = listings.findIndex(
      (c) => c.listing.mlsNumber === lmMls || (lmMls && c.listing.mlsNumber === sanitizeMlsNumber(lmMatch[1])),
    );
    if (existingIdx >= 0) {
      const existing = listings[existingIdx];
      if (existing.listing.lat == null && lmLat != null) {
        existing.listing.lat = lmLat;
        existing.fieldSources.lat = "inline ListingModel";
      }
      if (existing.listing.lng == null && lmLng != null) {
        existing.listing.lng = lmLng;
        existing.fieldSources.lng = "inline ListingModel";
      }
      if (!existing.listing.mlsNumber && lmMls) {
        existing.listing.mlsNumber = lmMls;
        existing.fieldSources.mlsNumber = "inline ListingModel";
      }
    } else {
      listings.push({
        listing: {
          address: "",
          propertyType: null,
          description: null,
          lat: lmLat,
          lng: lmLng,
          mlsNumber: lmMls,
        },
        source: "inline",
        fieldSources: {
          lat: lmLat != null ? "inline ListingModel" : undefined,
          lng: lmLng != null ? "inline ListingModel" : undefined,
          mlsNumber: lmMls ? "inline ListingModel" : undefined,
        },
      });
    }
  }

  return { listings, scriptsScanned: scripts.length };
}

// ---------------------------------------------------------------------------
// Shared extraction helpers (exported for use by other site extractors)
// ---------------------------------------------------------------------------

export function listingsFromJsonLd(): CandidateListing[] {
  const listings: CandidateListing[] = [];
  const scripts = [...document.querySelectorAll('script[type="application/ld+json"]')];
  for (const script of scripts) {
    const text = script.textContent?.trim();
    if (!text) continue;

    try {
      const parsed = JSON.parse(text) as unknown;
      const nodes = Array.isArray(parsed)
        ? parsed
        : typeof parsed === "object" && parsed && Array.isArray((parsed as Record<string, unknown>)["@graph"])
          ? ((parsed as Record<string, unknown>)["@graph"] as unknown[])
          : [parsed];

      for (const node of nodes) {
        if (!node || typeof node !== "object") continue;
        const obj = node as Record<string, unknown>;
        const addressObj = (obj.address ?? null) as Record<string, unknown> | null;
        const geoObj = (obj.geo ?? null) as Record<string, unknown> | null;
        const address = normalizeAddress({
          streetAddress: toStringValue(addressObj?.streetAddress),
          city: toStringValue(addressObj?.addressLocality),
          province: toStringValue(addressObj?.addressRegion),
          postalCode: toStringValue(addressObj?.postalCode),
        });

        const mlsNumber = sanitizeMlsNumber(
          toStringValue(obj.sku) ||
            toStringValue(obj.identifier) ||
            toStringValue((obj.mainEntity as Record<string, unknown> | undefined)?.identifier),
        );

        if (!address && !mlsNumber) continue;

        const rawCategory = toStringValue(obj.category);
        const propertyType =
          (rawCategory && rawCategory.includes(">") ? rawCategory.replace(/\s*>\s*/g, " / ") : null) ||
          toStringValue(obj.additionalType) ||
          (rawCategory || null) ||
          (toStringValue(obj["@type"]) !== "Product" ? toStringValue(obj["@type"]) : null) ||
          toStringValue((obj.mainEntity as Record<string, unknown> | undefined)?.["@type"]);

        listings.push({
          listing: {
            address,
            propertyType: propertyType || null,
            description:
              toStringValue(obj.description) ||
              toStringValue((obj.mainEntity as Record<string, unknown> | undefined)?.description),
            lat: toNumberValue(geoObj?.latitude),
            lng: toNumberValue(geoObj?.longitude),
            mlsNumber,
          },
          source: "jsonld",
          fieldSources: {
            address: address ? "json-ld address" : undefined,
            propertyType: propertyType ? "json-ld type" : undefined,
            description: toStringValue(obj.description) ? "json-ld description" : undefined,
            lat: toNumberValue(geoObj?.latitude) != null ? "json-ld geo" : undefined,
            lng: toNumberValue(geoObj?.longitude) != null ? "json-ld geo" : undefined,
            mlsNumber: mlsNumber ? "json-ld identifier" : undefined,
          },
        });
      }
    } catch {
      // Ignore invalid JSON-LD blocks.
    }
  }
  return listings;
}

function pickBestListing(listings: ListingData[]): ListingData {
  // Score each listing by completeness, then merge all fields into the winner.
  let best = listings[0];
  let bestScore = -1;
  for (const listing of listings) {
    let score = 0;
    if (listing.address.trim()) score += 1;
    if (listing.propertyType) score += 1;
    if (listing.description) score += 1;
    if (listing.lat != null && listing.lng != null) score += 3; // coords are critical
    if (listing.mlsNumber) score += 1;
    if (score > bestScore) {
      bestScore = score;
      best = listing;
    }
  }

  // Fill any remaining nulls from other listings
  for (const listing of listings) {
    if (listing === best) continue;
    if (!best.address.trim() && listing.address.trim()) best = { ...best, address: listing.address };
    if (!best.propertyType && listing.propertyType) best = { ...best, propertyType: listing.propertyType };
    if (!best.description && listing.description) best = { ...best, description: listing.description };
    if (best.lat == null && listing.lat != null) best = { ...best, lat: listing.lat };
    if (best.lng == null && listing.lng != null) best = { ...best, lng: listing.lng };
    if (!best.mlsNumber && listing.mlsNumber) best = { ...best, mlsNumber: listing.mlsNumber };
  }

  return best;
}

function mergeCandidates(candidates: CandidateListing[]): {
  listings: ListingData[];
  fieldSources: ListingFieldSourcesByKey;
} {
  const merged = new Map<string, CandidateListing>();

  for (const candidate of candidates) {
    const key = listingKey(candidate.listing);
    if (!key) continue;
    const existing = merged.get(key);
    if (!existing) {
      merged.set(key, candidate);
      continue;
    }
    merged.set(key, mergeListingCandidates(existing, candidate));
  }

  const listings: ListingData[] = [];
  const fieldSources: ListingFieldSourcesByKey = {};
  for (const [key, candidate] of merged.entries()) {
    if (!candidate.listing.address.trim()) continue;
    listings.push(candidate.listing);
    fieldSources[key] = candidate.fieldSources;
  }

  return { listings, fieldSources };
}

function mergeListingCandidates(base: CandidateListing, incoming: CandidateListing): CandidateListing {
  const merged: ListingData = {
    address: chooseString(base.listing.address, incoming.listing.address, base.source, incoming.source),
    propertyType: chooseNullableString(
      base.listing.propertyType,
      incoming.listing.propertyType,
      base.source,
      incoming.source,
    ),
    description: chooseNullableString(
      base.listing.description,
      incoming.listing.description,
      base.source,
      incoming.source,
    ),
    lat: chooseNumber(base.listing.lat, incoming.listing.lat, base.source, incoming.source),
    lng: chooseNumber(base.listing.lng, incoming.listing.lng, base.source, incoming.source),
    mlsNumber: chooseNullableString(
      sanitizeMlsNumber(base.listing.mlsNumber),
      sanitizeMlsNumber(incoming.listing.mlsNumber),
      base.source,
      incoming.source,
    ),
  };

  const mergedSources: FieldSources = { ...base.fieldSources };
  for (const field of ["address", "propertyType", "description", "lat", "lng", "mlsNumber"] as ListingField[]) {
    const before = base.listing[field];
    const after = merged[field];
    if (after !== before && incoming.fieldSources[field]) {
      mergedSources[field] = incoming.fieldSources[field];
    }
  }

  return {
    listing: merged,
    source: SOURCE_PRIORITY[incoming.source] >= SOURCE_PRIORITY[base.source] ? incoming.source : base.source,
    fieldSources: mergedSources,
  };
}

export function extractLabeledValues(root: ParentNode): Record<string, string[]> {
  const labeled: Record<string, string[]> = {};

  const pushValue = (label: string, value: string) => {
    const normalizedLabel = normalizeLabel(label);
    const normalizedValue = cleanText(value);
    if (!normalizedLabel || !normalizedValue) return;
    if (!labeled[normalizedLabel]) labeled[normalizedLabel] = [];
    if (!labeled[normalizedLabel].includes(normalizedValue)) {
      labeled[normalizedLabel].push(normalizedValue);
    }
  };

  for (const dt of root.querySelectorAll("dt")) {
    const label = cleanText(dt.textContent ?? "");
    const value = cleanText(dt.nextElementSibling?.textContent ?? "");
    pushValue(label, value);
  }

  for (const label of root.querySelectorAll("strong, b, [class*='abel'], [class*='title']")) {
    const labelText = cleanText(label.textContent ?? "");
    if (!labelText || labelText.length > 40 || labelText.length < 3) continue;
    const sibling = label.nextElementSibling;
    if (sibling) {
      const siblingText = cleanText(sibling.textContent ?? "");
      if (siblingText && siblingText !== labelText) {
        pushValue(labelText, siblingText);
        continue;
      }
    }
    const parent = label.parentElement;
    if (parent) {
      const parentText = cleanText(parent.textContent ?? "");
      const valueAfterLabel = parentText.startsWith(labelText)
        ? cleanText(parentText.slice(labelText.length))
        : "";
      if (valueAfterLabel) {
        pushValue(labelText, valueAfterLabel);
      }
    }
  }

  for (const row of root.querySelectorAll("li, p, div, span")) {
    const text = cleanText(row.textContent ?? "");
    const match = text.match(/^([A-Za-z0-9®#\s]{2,40})\s*:\s*(.+)$/);
    if (!match) continue;
    pushValue(match[1], match[2]);
  }

  return labeled;
}

export function factFirst(facts: Record<string, string[]>, keys: string[]): string {
  for (const key of keys) {
    const values = facts[normalizeLabel(key)];
    if (!values?.length) continue;
    const candidate =
      values.find((value) => value.length > 1 && !isPlaceholderValue(value)) ?? "";
    if (candidate) return candidate;
  }
  return "";
}

export function firstText(root: ParentNode, selectors: string[]): string {
  for (const selector of selectors) {
    const node = root.querySelector(selector);
    if (!node) continue;
    if (node instanceof HTMLMetaElement) {
      const content = cleanText(node.content);
      if (content && !isPlaceholderValue(content)) return content;
      continue;
    }
    const text = cleanText(node.textContent ?? "");
    if (text && !isPlaceholderValue(text)) return text;
  }
  return "";
}

export function firstDescriptionFromSelectors(root: ParentNode, descriptionSelectors?: string[]): string {
  const selectors = descriptionSelectors ?? DETAIL_DESCRIPTION_SELECTORS;
  const description = firstText(root, selectors);
  if (description.length >= 50) return description;

  for (const heading of root.querySelectorAll("h1, h2, h3, h4, h5, h6")) {
    const headingText = cleanText(heading.textContent ?? "").toLowerCase();
    if (!headingText.includes("description") && !headingText.includes("remarks")) continue;

    let sibling = heading.nextElementSibling;
    while (sibling) {
      if (/^h[1-6]$/i.test(sibling.tagName)) break;

      const text = cleanText(sibling.textContent ?? "");
      if (text.length >= 50) return text;
      sibling = sibling.nextElementSibling;
    }
  }

  const candidates = root.querySelectorAll("p, div, section");
  let best = "";
  for (const el of candidates) {
    const tag = el.tagName.toLowerCase();
    const parent = el.parentElement;
    if (parent) {
      const parentTag = parent.tagName.toLowerCase();
      if (parentTag === "nav" || parentTag === "header" || parentTag === "footer") continue;
    }
    if (tag === "div" && el.children.length > 5) continue;

    const text = cleanText(el.textContent ?? "");
    const sentenceCount = (text.match(/[.!?]\s/g) ?? []).length;
    if (text.length >= 100 && sentenceCount >= 2) {
      if (!best || (text.length < best.length && text.length >= 100)) {
        best = text;
      }
    }
  }

  if (best.length >= 100) return best;

  const metaDesc = firstText(root, ['meta[name="description"]']);
  if (metaDesc.length >= 20) return metaDesc;

  return description.length >= 20 ? description : "";
}

export function firstNumericText(root: ParentNode, selectors: string[]): number | null {
  for (const selector of selectors) {
    const node = root.querySelector(selector);
    if (!node) continue;
    const raw = node instanceof HTMLMetaElement ? node.content : node.textContent ?? "";
    const numeric = toNumberValue(cleanText(raw));
    if (numeric != null) return numeric;
  }
  return null;
}

export function listingKey(listing: ListingData): string {
  const mls = sanitizeMlsNumber(listing.mlsNumber);
  if (mls) return mls.toLowerCase();
  const address = listing.address.trim().toLowerCase();
  return address || "";
}

export function parseAddressText(raw: string): string {
  if (!raw) return "";
  if (raw.includes("|")) {
    const [streetAddress, city, province, postalCode] = raw.split("|").map((part) => part.trim());
    return normalizeAddress({ streetAddress, city, province, postalCode });
  }
  return normalizeAddress({ streetAddress: raw });
}

export function sanitizeMlsNumber(value: string | null | undefined): string | null {
  if (!value) return null;
  const normalized = cleanText(value)
    .replace(/^MLS(?:®)?\s*#?\s*/i, "")
    .replace(/^number[:\s-]*/i, "")
    .replace(/[^A-Za-z0-9-]/g, "");
  if (!normalized) return null;
  if (/^(num|number|mls|reference|na|n\/a|null|none|unknown)$/i.test(normalized)) return null;
  if (normalized.length < 4) return null;
  return normalized.toUpperCase();
}

export function extractMlsNumber(text: string): string | null {
  const match =
    text.match(/MLS(?:®)?\s*(?:Number|#)?\s*[:\-]?\s*([A-Za-z0-9-]{4,})/i) ||
    text.match(/Reference\s*Number\s*[:\-]?\s*([A-Za-z0-9-]{4,})/i);
  return sanitizeMlsNumber(match?.[1] ?? null);
}

function chooseString(
  current: string,
  incoming: string,
  currentSource: ListingSource,
  incomingSource: ListingSource,
): string {
  const currentClean = cleanText(current);
  const incomingClean = cleanText(incoming);
  if (!currentClean) return incomingClean;
  if (!incomingClean) return currentClean;
  if (incomingClean.length > currentClean.length + 8) return incomingClean;
  return SOURCE_PRIORITY[incomingSource] >= SOURCE_PRIORITY[currentSource] ? incomingClean : currentClean;
}

function chooseNullableString(
  current: string | null,
  incoming: string | null,
  currentSource: ListingSource,
  incomingSource: ListingSource,
): string | null {
  const chosen = chooseString(current ?? "", incoming ?? "", currentSource, incomingSource);
  return chosen || null;
}

function chooseNumber(
  current: number | null,
  incoming: number | null,
  currentSource: ListingSource,
  incomingSource: ListingSource,
): number | null {
  if (current == null) return incoming;
  if (incoming == null) return current;
  if (Math.abs(incoming % 1) > Math.abs(current % 1)) return incoming;
  return SOURCE_PRIORITY[incomingSource] >= SOURCE_PRIORITY[currentSource] ? incoming : current;
}

export function normalizeAddress(components: {
  streetAddress?: string | null;
  city?: string | null;
  province?: string | null;
  postalCode?: string | null;
}): string {
  const street = cleanText(components.streetAddress ?? "");
  const city = cleanText((components.city ?? "").replace(/\s*\(.*?\)\s*/g, " "));
  const province = cleanText(components.province ?? "");
  const postalCode = cleanText(components.postalCode ?? "");

  return [street, city, province, postalCode]
    .filter(Boolean)
    .join(", ")
    .replace(/,\s*,+/g, ", ")
    .trim();
}

export function normalizeLabel(label: string): string {
  return cleanText(label).toLowerCase().replace(/\s+/g, " ");
}

export function cleanText(value: string): string {
  return decodeJsString(value).replace(/\s+/g, " ").trim();
}

export function decodeJsString(value: string): string {
  return value
    .replace(/\\u([\dA-Fa-f]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\"/g, '"');
}

export function toStringValue(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = cleanText(value);
  return trimmed.length ? trimmed : null;
}

export function firstMatch(input: string, pattern: RegExp): string {
  const match = input.match(pattern);
  if (!match) return "";
  if (match.groups) {
    const firstGroup = Object.values(match.groups)[0];
    if (typeof firstGroup === "string") return firstGroup.trim();
  }
  const capture = match[1];
  return typeof capture === "string" ? capture.trim() : "";
}

export function toNumberValue(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = parseFloat(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function isPlaceholderValue(value: string): boolean {
  const normalized = cleanText(value)
    .toLowerCase()
    .replace(/[^a-z0-9/]/g, "");
  return /^(num|number|na|n\/a|null|none|unknown|undefined|notavailable)$/.test(normalized);
}

export function combinePropertyAndBuildingType(propertyType: string, buildingType: string): string {
  const pt = cleanText(propertyType);
  const bt = cleanText(buildingType);
  if (!pt && !bt) return "";
  if (!bt) return pt;
  if (!pt) return bt;
  if (pt.toLowerCase() === bt.toLowerCase()) return pt;
  return `${pt} / ${bt}`;
}

function normalizeAddressForGeocodeRetry(address: string): string {
  return address
    .replace(/\bST\b/gi, "Street")
    .replace(/\bRD\b/gi, "Road")
    .replace(/\bAVE\b/gi, "Avenue")
    .replace(/\bBLVD\b/gi, "Boulevard")
    .replace(/\bDR\b/gi, "Drive")
    .replace(/\bLN\b/gi, "Lane")
    .replace(/\bPKWY\b/gi, "Parkway")
    .replace(/\b(\w)(\d\w\d)\b/g, "$1 $2")
    .replace(/\s{2,}/g, " ")
    .trim();
}

type GeocoderProvider = "nominatim" | "photon";

function detectGeocoderProvider(url: string): GeocoderProvider {
  return url.includes("photon.komoot.io") ? "photon" : "nominatim";
}

function parseGeocodeResponse(
  payload: unknown,
  provider: GeocoderProvider,
): { lat: number | string; lng: number | string } | null {
  if (provider === "photon") {
    const features =
      typeof payload === "object" && payload && Array.isArray((payload as Record<string, unknown>).features)
        ? ((payload as Record<string, unknown>).features as Array<Record<string, unknown>>)
        : [];
    const top = features[0];
    if (!top) return null;
    const geometry = (top.geometry ?? null) as Record<string, unknown> | null;
    const coords = Array.isArray(geometry?.coordinates) ? geometry?.coordinates : null;
    if (!coords || coords.length < 2) return null;
    const lng = coords[0];
    const lat = coords[1];
    return { lat: lat as number | string, lng: lng as number | string };
  }

  const entries = Array.isArray(payload) ? payload : [];
  const top = entries[0] as Record<string, unknown> | undefined;
  if (!top) return null;
  return {
    lat: (top.lat ?? null) as number | string,
    lng: (top.lon ?? null) as number | string,
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
