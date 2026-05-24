import type { ListingData } from "../types/listing";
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
  cleanText,
  decodeJsString,
  firstMatch,
  combinePropertyAndBuildingType,
  type CandidateListing,
  type ExtractionResult,
} from "./extract";

const ZOLO_CARD_SELECTORS = [
  '[class*="listing-card"]',
  '[class*="ListingCard"]',
  '[class*="card-listing"]',
  'article[class*="listing"]',
  ".listing-item",
].join(",");

const ZOLO_ADDRESS_SELECTORS = [
  '[class*="listing-address"]',
  '[class*="ListingAddress"]',
  'h1[class*="address"]',
  '[class*="addr"]',
  "h1",
];

const ZOLO_TYPE_SELECTORS = [
  '[class*="listing-type"]',
  '[class*="property-type"]',
  '[class*="propertyType"]',
  '[class*="PropertyType"]',
  '[class*="buildingType"]',
];

const ZOLO_DESCRIPTION_SELECTORS = [
  '[class*="listing-description"]',
  '[class*="ListingDescription"]',
  '[class*="remarks"]',
  '[class*="Remarks"]',
  '[class*="description"]',
  '[id*="remarks"]',
  '[id*="description"]',
];

export class ZoloListingExtractor extends ListingExtractor {
  protected extractFromDom(): ExtractionResult {
    const cards = [...document.querySelectorAll(ZOLO_CARD_SELECTORS)] as HTMLElement[];
    const candidates: CandidateListing[] = [];
    let cardListings = 0;

    for (const card of cards) {
      const candidate = listingFromZoloCard(card);
      if (candidate) {
        candidates.push(candidate);
        cardListings += 1;
      }
    }

    const detailCandidate = listingFromZoloDetailPage();
    if (detailCandidate) {
      candidates.push(detailCandidate);
    }

    const jsonLdCandidates = listingsFromJsonLd();
    candidates.push(...jsonLdCandidates);

    const inlineScriptResult = listingsFromZoloInlineScripts();
    candidates.push(...inlineScriptResult.listings);

    const isDetailPage =
      /^\/(real-estate|listing|homes)\//.test(window.location.pathname) &&
      !!document.querySelector(ZOLO_ADDRESS_SELECTORS.join(","));
    const pageType = isDetailPage
      ? "detail" as const
      : cards.length > 0
        ? "search" as const
        : "other" as const;

    return {
      candidates,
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
        hasListingAddress: !!document.querySelector(ZOLO_ADDRESS_SELECTORS.join(",")),
        hasListingType: !!document.querySelector(ZOLO_TYPE_SELECTORS.join(",")),
        hasListingDescription: !!document.querySelector(ZOLO_DESCRIPTION_SELECTORS.join(",")),
        jsonLdScripts: document.querySelectorAll('script[type="application/ld+json"]').length,
        inlineScriptsScanned: inlineScriptResult.scriptsScanned,
      },
    };
  }
}

function listingFromZoloCard(card: HTMLElement): CandidateListing | null {
  const address = firstText(card, [
    '[class*="address"]',
    '[class*="addr"]',
    "h2",
    "h3",
  ]);
  if (!address) return null;

  const mlsNumber = sanitizeMlsNumber(
    card.getAttribute("data-mls") ||
    card.getAttribute("data-listing-id") ||
    extractMlsNumber(card.textContent ?? ""),
  );

  const listing: ListingData = {
    address: normalizeAddress({ streetAddress: address }) || address,
    propertyType: firstText(card, ['[class*="type"]', '[class*="property-type"]']) || null,
    description: null,
    lat: null,
    lng: null,
    mlsNumber,
  };

  return {
    listing,
    source: "card",
    fieldSources: {
      address: "card selector",
      propertyType: listing.propertyType ? "card selector" : undefined,
      mlsNumber: mlsNumber ? "card data attribute" : undefined,
    },
  };
}

function listingFromZoloDetailPage(): CandidateListing | null {
  if (!/^\/(real-estate|listing|homes)\//.test(window.location.pathname)) return null;

  const facts = extractLabeledValues(document);
  const addressRaw = firstText(document, ZOLO_ADDRESS_SELECTORS);
  const address = normalizeAddress({ streetAddress: addressRaw ?? "" });
  if (!address) return null;

  const propertyTypeRaw =
    firstText(document, ZOLO_TYPE_SELECTORS) ||
    factFirst(facts, ["property type", "type", "style", "home type"]);
  const buildingTypeRaw = factFirst(facts, ["building type"]);
  const propertyType = combinePropertyAndBuildingType(propertyTypeRaw, buildingTypeRaw);

  const description =
    firstDescriptionFromSelectors(document, ZOLO_DESCRIPTION_SELECTORS) ||
    factFirst(facts, ["public remarks", "description", "remarks"]);

  const mlsNumber = sanitizeMlsNumber(
    firstText(document, ['[class*="mls"]', '[data-testid*="mls"]']) ||
      factFirst(facts, ["mls", "mls number", "mls® number", "mls#", "reference number"]) ||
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

function listingsFromZoloInlineScripts(): { listings: CandidateListing[]; scriptsScanned: number } {
  const listings: CandidateListing[] = [];
  const scripts = [...document.querySelectorAll("script")];

  for (const script of scripts) {
    const text = script.textContent;
    if (!text || text.length < 200) continue;
    const normalizedText = decodeJsString(text);

    const address =
      firstMatch(normalizedText, /"streetAddress"\s*:\s*"([^"]+)"/i) ||
      firstMatch(normalizedText, /"address"\s*:\s*"([^"]+)"/i);
    const city = firstMatch(normalizedText, /"city"\s*:\s*"([^"]+)"/i) ||
      firstMatch(normalizedText, /"addressLocality"\s*:\s*"([^"]+)"/i);
    const province = firstMatch(normalizedText, /"province"\s*:\s*"([^"]+)"/i) ||
      firstMatch(normalizedText, /"addressRegion"\s*:\s*"([^"]+)"/i);
    const postalCode = firstMatch(normalizedText, /"postalCode"\s*:\s*"([^"]+)"/i);

    const fullAddress = normalizeAddress({
      streetAddress: address,
      city,
      province,
      postalCode,
    });

    const propertyTypeRaw =
      firstMatch(normalizedText, /"PropertyType"\s*:\s*"([^"]+)"/i) ||
      firstMatch(normalizedText, /"propertyType"\s*:\s*"([^"]+)"/i) ||
      firstMatch(normalizedText, /"Type"\s*:\s*"([^"]+)"/) ||
      "";
    const buildingTypeRaw =
      firstMatch(normalizedText, /"BuildingType"\s*:\s*"([^"]+)"/i) ||
      firstMatch(normalizedText, /"buildingType"\s*:\s*"([^"]+)"/i) ||
      "";
    const propertyType = combinePropertyAndBuildingType(propertyTypeRaw, buildingTypeRaw) || null;

    const description =
      firstMatch(normalizedText, /"publicRemarks"\s*:\s*"([^"]{20,})"/i) ||
      firstMatch(normalizedText, /"description"\s*:\s*"([^"]{20,})"/i) ||
      firstMatch(normalizedText, /"remarks"\s*:\s*"([^"]{20,})"/i) ||
      null;

    const mlsNumber = sanitizeMlsNumber(
      firstMatch(normalizedText, /"mlsNumber"\s*:\s*"([^"]+)"/i) ||
        firstMatch(normalizedText, /"MlsNumber"\s*:\s*"([^"]+)"/i) ||
        firstMatch(normalizedText, /"listingId"\s*:\s*"([^"]+)"/i),
    );

    const lat = toNumberValue(
      firstMatch(normalizedText, /"listing_latitude"\s*:\s*"?(?<lat>-?\d+(?:\.\d+)?)"?/) ||
        firstMatch(normalizedText, /"latitude"\s*:\s*"?(?<lat>-?\d+(?:\.\d+)?)"?/i) ||
        firstMatch(normalizedText, /"lat"\s*:\s*"?(?<lat>-?\d+(?:\.\d+)?)"?/i),
    );
    const lng = toNumberValue(
      firstMatch(normalizedText, /"listing_longitude"\s*:\s*"?(?<lng>-?\d+(?:\.\d+)?)"?/) ||
        firstMatch(normalizedText, /"longitude"\s*:\s*"?(?<lng>-?\d+(?:\.\d+)?)"?/i) ||
        firstMatch(normalizedText, /"lng"\s*:\s*"?(?<lng>-?\d+(?:\.\d+)?)"?/i),
    );

    if (!fullAddress && !mlsNumber) continue;
    listings.push({
      listing: {
        address: fullAddress,
        propertyType,
        description,
        lat,
        lng,
        mlsNumber,
      },
      source: "inline",
      fieldSources: {
        address: fullAddress ? "inline script address" : undefined,
        propertyType: propertyType ? "inline script type" : undefined,
        description: description ? "inline script remarks" : undefined,
        lat: lat != null ? "inline script coordinates" : undefined,
        lng: lng != null ? "inline script coordinates" : undefined,
        mlsNumber: mlsNumber ? "inline script listing id" : undefined,
      },
    });
  }

  return { listings, scriptsScanned: scripts.length };
}
