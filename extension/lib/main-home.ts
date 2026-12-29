import type { ListingData } from "../types/listing";

/** "#5 - 10 Main St, Toronto" -> numbers "10 5" and street name "main" (or "5th"). */
function homeSignature(address: string): string | null {
  const street = address.toLowerCase().split(",")[0]!.replace(/\b[a-z]\d[a-z]\s*\d[a-z]\d\b/g, "");
  const numbers = street.match(/\b\d+[a-z]?\b/g);
  const word = street.match(/\b\d+(st|nd|rd|th)\b/)?.[0] ??
    street.replace(/\b(unit|apt|apartment|suite)\b/g, "").match(/\b[a-z]{3,}\b/)?.[0];
  return numbers && word ? `${[...numbers].sort().join(" ")} ${word}` : null;
}

export function isSameHome(a: ListingData, b: ListingData): boolean {
  if (a.mlsNumber && a.mlsNumber === b.mlsNumber) return true;
  const signature = homeSignature(a.address);
  return signature !== null && signature === homeSignature(b.address);
}

/**
 * A detail page often lists nearby homes too. Start from the home the page is about and fill its gaps
 * only from entries for that same home, never from a neighbour. Null when the page doesn't say which home it is about.
 */
export function pickMainHome(listings: ListingData[], detail: ListingData | null, pathname: string): ListingData | null {
  const inUrl = listings.find((l) => l.mlsNumber && /^\d+$/.test(l.mlsNumber) && pathname.includes(`/${l.mlsNumber}_zpid`));
  const main = (detail?.address.trim() ? detail : null) ?? inUrl;
  if (!main) return null;

  const same = listings.filter((l) => l !== main && (isSameHome(l, main) || (l === inUrl && main === detail)));
  const filled = { ...main };
  for (const other of same) {
    filled.propertyType ||= other.propertyType;
    filled.description ||= other.description;
    filled.mlsNumber ||= other.mlsNumber;
    if ((filled.lat == null || filled.lng == null) && other.lat != null && other.lng != null) {
      filled.lat = other.lat;
      filled.lng = other.lng;
    }
  }
  return filled;
}
