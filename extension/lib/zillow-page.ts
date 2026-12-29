import type { ListingData } from "../types/listing";

type Json = Record<string, unknown>;
const object = (value: unknown): Json | null => (value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : null);
const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");
const number = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);
const path = (url: string): string | null => {
  try {
    return new URL(url, "https://www.zillow.com").pathname.toLowerCase().replace(/\/+$/, "");
  } catch {
    return null;
  }
};

/** A page about one home (/homedetails/) or one building (/b/, /apartments/). */
export function zillowPageKind(pathname: string): "home" | "building" | null {
  if (pathname.startsWith("/homedetails/")) return "home";
  // Without the ID part, "/apartments/" is a landing page, not a building.
  return /^\/(b|apartments)\/[^/]+/.test(pathname) ? "building" : null;
}

/**
 * Zillow changes pages without reloading, so __NEXT_DATA__ and some meta tags still describe the page opened first.
 * Only trust a JSON-LD listing whose own address on the web is the page we are on.
 */
export function listingForZillowPage(jsonLd: string[], pathname: string): ListingData | null {
  for (const raw of jsonLd) {
    let node: Json | null;
    try {
      node = object(JSON.parse(raw));
    } catch {
      continue; // not JSON, so it can't be this page's listing
    }
    if (!node || ![node["@type"]].flat().includes("RealEstateListing")) continue;
    if (path(text(node.url) || text(node["@id"])) !== path(pathname)) continue;

    const place = object(node.about) ?? object(object(node.offers)?.itemOffered);
    const address = object(place?.address), geo = object(place?.geo);
    const street = text(address?.streetAddress);
    if (!street) continue;
    const region = [text(address?.addressRegion), text(address?.postalCode).replace(/^(\w{3})(\w{3})$/, "$1 $2")].filter(Boolean).join(" ");
    const lat = number(geo?.latitude), lng = number(geo?.longitude);
    return {
      address: [street, text(address?.addressLocality), region].filter(Boolean).join(", "),
      propertyType: text(place?.["@type"]).replace(/([a-z])([A-Z])/g, "$1 $2") || null,
      description: text(node.description) || null,
      lat: lng === null ? null : lat,
      lng: lat === null ? null : lng,
      mlsNumber: null,
    };
  }
  return null;
}
