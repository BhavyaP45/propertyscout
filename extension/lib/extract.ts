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
  '[class*="description"]',
  'meta[name="description"]',
];

type ListingListener = (listings: ListingData[]) => void;
type ListingField = keyof ListingData;
type ListingSource = "card" | "detail" | "jsonld" | "inline";
type FieldSources = Partial<Record<ListingField, string>>;
type ListingFieldSourcesByKey = Record<string, FieldSources>;

type CandidateListing = {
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
  listingFieldSources: ListingFieldSourcesByKey;
};

type ExtractListingsResult = {
  listings: ListingData[];
  diagnostics: ExtractionDiagnostics;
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
  listingFieldSources: {},
};

const SOURCE_PRIORITY: Record<ListingSource, number> = {
  detail: 4,
  inline: 3,
  jsonld: 2,
  card: 1,
};

export class RealtorListingExtractor {
  private readonly listings = new Map<string, ListingData>();
  private readonly listeners = new Set<ListingListener>();
  private diagnostics: ExtractionDiagnostics = EMPTY_DIAGNOSTICS;
  private started = false;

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
    const extraction = extractListingsFromDom();
    this.diagnostics = extraction.diagnostics;
    this.listings.clear();

    for (const listing of extraction.listings) {
      const key = listing.mlsNumber?.trim() || listing.address.trim().toLowerCase();
      this.listings.set(key, listing);
    }

    const snapshot = this.getListings();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
    return { listings: snapshot, diagnostics: this.diagnostics };
  }
}

function extractListingsFromDom(): ExtractListingsResult {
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

  const detailCandidate = listingFromDetailPage();
  if (detailCandidate) {
    candidates.push(detailCandidate);
  }

  const jsonLdCandidates = listingsFromJsonLd();
  candidates.push(...jsonLdCandidates);

  const inlineScriptResult = listingsFromInlineScripts();
  candidates.push(...inlineScriptResult.listings);

  const mergedResult = mergeCandidates(candidates);
  const isDetailPage = window.location.pathname.startsWith("/real-estate/");
  const pageType: ExtractionDiagnostics["pageType"] = isDetailPage
    ? "detail"
    : cards.length > 0
      ? "search"
      : "other";

  return {
    listings: mergedResult.listings,
    diagnostics: {
      pageType,
      pathname: window.location.pathname,
      refreshedAt: new Date().toISOString(),
      sourceCounts: {
        cardsMatched: cards.length,
        cardListings,
        detailListings: detailCandidate ? 1 : 0,
        jsonLdListings: jsonLdCandidates.length,
        inlineListings: inlineScriptResult.listings.length,
        totalBeforeDedupe: candidates.length,
        totalAfterDedupe: mergedResult.listings.length,
      },
      selectorSignals: {
        hasListingAddress: !!document.querySelector('[data-testid*="address"]'),
        hasListingType: !!document.querySelector('[data-testid*="type"]'),
        hasListingDescription: !!document.querySelector('[data-testid*="description"]'),
        jsonLdScripts: document.querySelectorAll('script[type="application/ld+json"]').length,
        inlineScriptsScanned: inlineScriptResult.scriptsScanned,
      },
      listingFieldSources: mergedResult.fieldSources,
    },
  };
}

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

function listingFromDetailPage(): CandidateListing | null {
  if (!window.location.pathname.startsWith("/real-estate/")) return null;

  const facts = extractLabeledValues(document);
  const addressRaw = firstText(document, DETAIL_ADDRESS_SELECTORS);
  const address = normalizeAddress({ streetAddress: addressRaw ?? "" });
  if (!address) return null;

  const propertyType =
    firstText(document, DETAIL_TYPE_SELECTORS) ||
    factFirst(facts, ["property type", "type", "building type", "style"]);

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

function listingsFromInlineScripts(): { listings: CandidateListing[]; scriptsScanned: number } {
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
    const propertyType =
      firstMatch(normalizedText, /"PropertyType"\s*:\s*"([^"]+)"/i) ||
      firstMatch(normalizedText, /"Type"\s*:\s*"([^"]+)"/) ||
      firstMatch(normalizedText, /"Building"\s*:\s*\{[^}]*"Type"\s*:\s*"([^"]+)"/i) ||
      null;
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

  return { listings, scriptsScanned: scripts.length };
}

function listingsFromJsonLd(): CandidateListing[] {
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

        const propertyType =
          toStringValue(obj.additionalType) ||
          toStringValue(obj["@type"]) ||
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

function extractLabeledValues(root: ParentNode): Record<string, string[]> {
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

  for (const row of root.querySelectorAll("li, p, div, span")) {
    const text = cleanText(row.textContent ?? "");
    const match = text.match(/^([A-Za-z0-9®#\s]{2,40})\s*:\s*(.+)$/);
    if (!match) continue;
    pushValue(match[1], match[2]);
  }

  return labeled;
}

function factFirst(facts: Record<string, string[]>, keys: string[]): string {
  for (const key of keys) {
    const values = facts[normalizeLabel(key)];
    if (!values?.length) continue;
    const candidate = values.find((value) => value.length > 1) ?? "";
    if (candidate) return candidate;
  }
  return "";
}

function firstText(root: ParentNode, selectors: string[]): string {
  for (const selector of selectors) {
    const node = root.querySelector(selector);
    if (!node) continue;
    if (node instanceof HTMLMetaElement) {
      const content = cleanText(node.content);
      if (content) return content;
      continue;
    }
    const text = cleanText(node.textContent ?? "");
    if (text) return text;
  }
  return "";
}

function firstDescriptionFromSelectors(root: ParentNode): string {
  const description = firstText(root, DETAIL_DESCRIPTION_SELECTORS);
  if (description.length >= 20) return description;
  return "";
}

function firstNumericText(root: ParentNode, selectors: string[]): number | null {
  for (const selector of selectors) {
    const node = root.querySelector(selector);
    if (!node) continue;
    const raw = node instanceof HTMLMetaElement ? node.content : node.textContent ?? "";
    const numeric = toNumberValue(cleanText(raw));
    if (numeric != null) return numeric;
  }
  return null;
}

function listingKey(listing: ListingData): string {
  const mls = sanitizeMlsNumber(listing.mlsNumber);
  if (mls) return mls.toLowerCase();
  const address = listing.address.trim().toLowerCase();
  return address || "";
}

function parseAddressText(raw: string): string {
  if (!raw) return "";
  if (raw.includes("|")) {
    const [streetAddress, city, province, postalCode] = raw.split("|").map((part) => part.trim());
    return normalizeAddress({ streetAddress, city, province, postalCode });
  }
  return normalizeAddress({ streetAddress: raw });
}

function sanitizeMlsNumber(value: string | null | undefined): string | null {
  if (!value) return null;
  const normalized = cleanText(value)
    .replace(/^MLS(?:®)?\s*#?\s*/i, "")
    .replace(/^number[:\s-]*/i, "")
    .replace(/[^A-Za-z0-9-]/g, "");
  if (!normalized) return null;
  if (/^(number|mls|reference)$/i.test(normalized)) return null;
  if (normalized.length < 4) return null;
  return normalized.toUpperCase();
}

function extractMlsNumber(text: string): string | null {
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

function normalizeAddress(components: {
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

function normalizeLabel(label: string): string {
  return cleanText(label).toLowerCase().replace(/\s+/g, " ");
}

function cleanText(value: string): string {
  return decodeJsString(value).replace(/\s+/g, " ").trim();
}

function decodeJsString(value: string): string {
  return value
    .replace(/\\u([\dA-Fa-f]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\"/g, '"');
}

function toStringValue(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = cleanText(value);
  return trimmed.length ? trimmed : null;
}

function firstMatch(input: string, pattern: RegExp): string {
  const match = input.match(pattern);
  if (!match) return "";
  if (match.groups) {
    const firstGroup = Object.values(match.groups)[0];
    if (typeof firstGroup === "string") return firstGroup.trim();
  }
  const capture = match[1];
  return typeof capture === "string" ? capture.trim() : "";
}

function toNumberValue(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = parseFloat(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

