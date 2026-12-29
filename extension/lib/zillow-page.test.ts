/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import { listingForZillowPage, zillowPageKind } from "./zillow-page.ts";

// Made-up homes, in the shape Zillow uses.
const place = (type: string, streetAddress: string, latitude: number) => ({
  "@type": type,
  address: { streetAddress, addressLocality: "Toronto", addressRegion: "ON", postalCode: "M1M1M1" },
  geo: { latitude, longitude: -79.4 },
});
const home = (slug: string, street: string, lat: number) => JSON.stringify({
  "@type": ["RealEstateListing", "Product"], url: `https://www.zillow.com/homedetails/${slug}/`, description: "Bright", offers: { itemOffered: place("SingleFamilyResidence", street, lat) },
});
const building = JSON.stringify({ "@type": "RealEstateListing", "@id": "https://www.zillow.com/b/9-example-rd-AbC/", about: place("ApartmentComplex", "9 Example Rd", 43.7), offers: [{ price: 1 }] });

test("ignores the listing left over from the page opened before", () => {
  const found = listingForZillowPage([home("old/1_zpid", "1 Old St", 43.1), "{broken", home("new/2_zpid", "2 New St #5", 43.6)], "/homedetails/new/2_zpid/");
  assert.deepEqual(found, { address: "2 New St #5, Toronto, ON M1M 1M1", propertyType: "Single Family Residence", description: "Bright", lat: 43.6, lng: -79.4, mlsNumber: null });
});
test("finds nothing when no listing matches the page", () => {
  assert.equal(listingForZillowPage([home("old/1_zpid", "1 Old St", 43.1), building], "/homedetails/new/2_zpid/"), null);
});
test("reads a building page", () => {
  assert.equal(listingForZillowPage([building], "/b/9-example-rd-abc")?.address, "9 Example Rd, Toronto, ON M1M 1M1");
});
test("tells home, building and search pages apart", () => {
  assert.equal(zillowPageKind("/homedetails/x/1_zpid/"), "home");
  assert.equal(zillowPageKind("/b/x-AbC/"), "building");
  assert.equal(zillowPageKind("/apartments/toronto-on/x/AbC/"), "building");
  assert.equal(zillowPageKind("/toronto-on/rentals/"), null);
  assert.equal(zillowPageKind("/apartments/"), null);
});
