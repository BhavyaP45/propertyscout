import type { ListingData } from "../types/listing";
import { listingForZillowPage, zillowPageKind } from "./zillow-page";
import {
  ListingExtractor,
  listingsFromJsonLd,
  firstText,
  firstDescriptionFromSelectors,
  firstNumericText,
  extractLabeledValues,
  factFirst,
  normalizeAddress,
  sanitizeMlsNumber,
  extractMlsNumber,
  toNumberValue,
  toStringValue,
  cleanText,
  decodeJsString,
  firstMatch,
  type CandidateListing,
  type ExtractionResult,
} from "./extract";

const ZILLOW_CARD_SELECTORS = [
  'article[data-test="property-card"]',
  '[class*="StyledPropertyCard"]',
  '[class*="ListItem"]',
  '[class*="property-card"]',
].join(",");

const ZILLOW_ADDRESS_SELECTORS = [
  '[data-test="property-card-addr"]',
  'address[data-test="property-card-addr"]',
  'h1[class*="address"]',
  '[class*="hdp__sc-"]',
  "h1",
];

const ZILLOW_TYPE_SELECTORS = [
  '[data-testid="home-type"]',
  '[class*="home-type"]',
  '[class*="homeType"]',
  '[class*="HomeType"]',
];

const ZILLOW_DESCRIPTION_SELECTORS = [
  '[data-testid="description"]',
  '[class*="Description"]',
  '[class*="description"]',
  '[id*="description"]',
];

export class ZillowListingExtractor extends ListingExtractor {
  protected extractFromDom(): ExtractionResult {
    const cards = [...document.querySelectorAll(ZILLOW_CARD_SELECTORS)] as HTMLElement[];
    const candidates: CandidateListing[] = [];
    let cardListings = 0;

    for (const card of cards) {
      const candidate = listingFromZillowCard(card);
      if (candidate) {
        candidates.push(candidate);
        cardListings += 1;
      }
    }

    const detailCandidate = listingFromZillowDetailPage();
    if (detailCandidate) {
      candidates.push(detailCandidate);
    }

    const jsonLdCandidates = listingsFromJsonLd();
    candidates.push(...jsonLdCandidates);

    const inlineScriptResult = listingsFromZillowInlineScripts();
    candidates.push(...inlineScriptResult.listings);

    // On a page about one place, its own JSON-LD wins and everything else may be about other homes.
    const kind = zillowPageKind(window.location.pathname);
    const pageListing = kind ? listingFromCurrentZillowPage(detailCandidate) : null;
    const used = pageListing ? [pageListing] : kind === "building" ? [] : candidates;

    const pageType = kind
      ? "detail" as const
      : cards.length > 0
        ? "search" as const
        : "other" as const;

    return {
      candidates: used,
      pageType,
      sourceCounts: {
        cardsMatched: cards.length,
        cardListings,
        detailListings: detailCandidate ? 1 : 0,
        jsonLdListings: jsonLdCandidates.length,
        inlineListings: inlineScriptResult.listings.length,
        totalBeforeDedupe: candidates.length,
        totalAfterDedupe: 0,
      },
      selectorSignals: {
        hasListingAddress: !!document.querySelector('[data-test="property-card-addr"], h1[class*="address"]'),
        hasListingType: !!document.querySelector('[data-testid="home-type"], [class*="homeType"]'),
        hasListingDescription: !!document.querySelector('[data-testid="description"], [class*="Description"]'),
        jsonLdScripts: document.querySelectorAll('script[type="application/ld+json"]').length,
        inlineScriptsScanned: inlineScriptResult.scriptsScanned,
      },
    };
  }
}

function listingFromZillowCard(card: HTMLElement): CandidateListing | null {
  const address = firstText(card, [
    '[data-test="property-card-addr"]',
    'address',
    '[class*="address"]',
    "h2",
    "h3",
  ]);
  if (!address) return null;

  const zpid = card.getAttribute("data-zpid") ||
    card.querySelector<HTMLAnchorElement>("a[href*='/homedetails/']")?.href?.match(/\/(\d+)_zpid/)?.[1] ||
    null;

  const listing: ListingData = {
    address: normalizeAddress({ streetAddress: address }) || address,
    propertyType: firstText(card, ['[class*="home-type"]', '[class*="homeType"]']) || null,
    description: null,
    lat: null,
    lng: null,
    mlsNumber: zpid,
  };

  return {
    listing,
    source: "card",
    fieldSources: {
      address: "card selector",
      propertyType: listing.propertyType ? "card selector" : undefined,
      mlsNumber: zpid ? "card zpid" : undefined,
    },
  };
}

function listingFromCurrentZillowPage(detail: CandidateListing | null): CandidateListing | null {
  const blocks = [...document.querySelectorAll('script[type="application/ld+json"]')].map((script) => script.textContent ?? "");
  const page = listingForZillowPage(blocks, window.location.pathname);
  if (!page) return null;

  const source = "json-ld for this page";
  return {
    listing: {
      ...page,
      propertyType: detail?.listing.propertyType || page.propertyType,
      mlsNumber: detail?.listing.mlsNumber ?? null,
    },
    source: "detail",
    fieldSources: {
      address: source,
      propertyType: detail?.listing.propertyType ? detail.fieldSources.propertyType : page.propertyType ? source : undefined,
      description: page.description ? source : undefined,
      lat: page.lat != null ? source : undefined,
      lng: page.lng != null ? source : undefined,
      mlsNumber: detail?.fieldSources.mlsNumber,
    },
  };
}

function listingFromZillowDetailPage(): CandidateListing | null {
  if (!/\/homedetails\//.test(window.location.pathname)) return null;

  const facts = extractLabeledValues(document);
  const addressRaw = firstText(document, ZILLOW_ADDRESS_SELECTORS);
  const address = normalizeAddress({ streetAddress: addressRaw ?? "" });
  if (!address) return null;

  const propertyType =
    firstText(document, ZILLOW_TYPE_SELECTORS) ||
    factFirst(facts, ["home type", "type", "property type"]);

  const description =
    firstDescriptionFromSelectors(document, ZILLOW_DESCRIPTION_SELECTORS) ||
    factFirst(facts, ["description", "overview"]);

  const zpidMatch = window.location.pathname.match(/\/(\d+)_zpid/);
  const zpid = zpidMatch?.[1] ?? null;

  const mlsNumber = sanitizeMlsNumber(
    firstText(document, ['[class*="mls"]', '[data-testid*="mls"]']) ||
      factFirst(facts, ["mls", "mls#", "mls number"]) ||
      extractMlsNumber(document.body.textContent ?? ""),
  ) || zpid;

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
      mlsNumber: mlsNumber ? (zpid && mlsNumber === zpid ? "detail zpid" : "detail facts/text") : undefined,
    },
  };
}

function listingsFromZillowInlineScripts(): { listings: CandidateListing[]; scriptsScanned: number } {
  const listings: CandidateListing[] = [];
  const scripts = [...document.querySelectorAll("script")];

  for (const script of scripts) {
    const text = script.textContent;
    if (!text || text.length < 200) continue;

    if (script.id === "__NEXT_DATA__") {
      try {
        const nextData = JSON.parse(text) as Record<string, unknown>;
        const extracted = extractFromNextData(nextData);
        listings.push(...extracted);
      } catch {
        // Invalid __NEXT_DATA__ JSON
      }
      continue;
    }

    if (text.includes("__NEXT_DATA__")) continue;

    const normalizedText = decodeJsString(text);

    const address =
      firstMatch(normalizedText, /"streetAddress"\s*:\s*"([^"]+)"/i) ||
      firstMatch(normalizedText, /"address"\s*:\s*\{[^}]*"streetAddress"\s*:\s*"([^"]+)"/i);
    const city = firstMatch(normalizedText, /"city"\s*:\s*"([^"]+)"/i);
    const state = firstMatch(normalizedText, /"state"\s*:\s*"([^"]+)"/i);
    const zipcode = firstMatch(normalizedText, /"zipcode"\s*:\s*"([^"]+)"/i);
    const fullAddress = normalizeAddress({
      streetAddress: address,
      city,
      province: state,
      postalCode: zipcode,
    });

    const zpid = firstMatch(normalizedText, /"zpid"\s*:\s*"?(\d+)"?/);
    const propertyType =
      firstMatch(normalizedText, /"homeType"\s*:\s*"([^"]+)"/i) ||
      firstMatch(normalizedText, /"propertyType"\s*:\s*"([^"]+)"/i) ||
      null;
    const description =
      firstMatch(normalizedText, /"description"\s*:\s*"([^"]{20,})"/i) || null;
    const lat = toNumberValue(
      firstMatch(normalizedText, /"latitude"\s*:\s*"?(?<lat>-?\d+(?:\.\d+)?)"?/i),
    );
    const lng = toNumberValue(
      firstMatch(normalizedText, /"longitude"\s*:\s*"?(?<lng>-?\d+(?:\.\d+)?)"?/i),
    );

    if (!fullAddress && !zpid) continue;
    listings.push({
      listing: {
        address: fullAddress,
        propertyType,
        description,
        lat,
        lng,
        mlsNumber: zpid || null,
      },
      source: "inline",
      fieldSources: {
        address: fullAddress ? "inline script address" : undefined,
        propertyType: propertyType ? "inline script homeType" : undefined,
        description: description ? "inline script description" : undefined,
        lat: lat != null ? "inline script coordinates" : undefined,
        lng: lng != null ? "inline script coordinates" : undefined,
        mlsNumber: zpid ? "inline script zpid" : undefined,
      },
    });
  }

  return { listings, scriptsScanned: scripts.length };
}

function extractFromNextData(data: Record<string, unknown>): CandidateListing[] {
  const seen = new Set<string>();
  const results: CandidateListing[] = [];

  const walk = (obj: unknown, depth: number): void => {
    if (depth > 8 || !obj || typeof obj !== "object") return;
    const record = obj as Record<string, unknown>;

    if (typeof record.zpid === "number" || typeof record.zpid === "string") {
      const zpid = String(record.zpid);
      if (seen.has(zpid)) return;
      seen.add(zpid);

      const addressData = record.address as Record<string, unknown> | undefined;
      const address = normalizeAddress({
        streetAddress: toStringValue(addressData?.streetAddress) ?? toStringValue(record.streetAddress),
        city: toStringValue(addressData?.city) ?? toStringValue(record.city),
        province: toStringValue(addressData?.state) ?? toStringValue(record.state),
        postalCode: toStringValue(addressData?.zipcode) ?? toStringValue(record.zipcode),
      });

      const listing: ListingData = {
        address,
        propertyType: toStringValue(record.homeType) ?? toStringValue(record.propertyType) ?? null,
        description: toStringValue(record.description) ?? null,
        lat: toNumberValue(record.latitude),
        lng: toNumberValue(record.longitude),
        mlsNumber: zpid,
      };

      if (address || zpid) {
        results.push({
          listing,
          source: "inline",
          fieldSources: {
            address: address ? "__NEXT_DATA__ address" : undefined,
            propertyType: listing.propertyType ? "__NEXT_DATA__ homeType" : undefined,
            description: listing.description ? "__NEXT_DATA__ description" : undefined,
            lat: listing.lat != null ? "__NEXT_DATA__ coordinates" : undefined,
            lng: listing.lng != null ? "__NEXT_DATA__ coordinates" : undefined,
            mlsNumber: zpid ? "__NEXT_DATA__ zpid" : undefined,
          },
        });
      }
      return;
    }

    for (const value of Object.values(record)) {
      if (Array.isArray(value)) {
        for (const item of value) walk(item, depth + 1);
      } else if (typeof value === "object" && value) {
        walk(value, depth + 1);
      }
    }
  };

  walk(data, 0);
  return results;
}
