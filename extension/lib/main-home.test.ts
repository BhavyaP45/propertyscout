/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import type { ListingData } from "../types/listing";
import { isSameHome, pickMainHome } from "./main-home.ts";

const home = (address: string, extra: Partial<ListingData> = {}): ListingData => ({ address, propertyType: null, description: null, lat: null, lng: null, mlsNumber: null, ...extra });
const nearby = home("99 Other Ave, Toronto", { lat: 43.75, lng: -79.5, mlsNumber: "222", propertyType: "CONDO", description: "Not this one" });

test("a nearby home with coordinates never replaces or fills the main home", () => {
  const main = home("10 Main St, Toronto", { mlsNumber: "111" });
  assert.deepEqual(pickMainHome([nearby, main], main, "/homedetails/x/111_zpid/"), main);
});

test("gaps are filled from other entries for the same home", () => {
  const main = home("10 Main St, Toronto", { mlsNumber: "C123" });
  const embedded = home("10 Main Street, Toronto, ON", { mlsNumber: "111", lat: 43.6, lng: -79.4 });
  const picked = pickMainHome([nearby, embedded, main], main, "/homedetails/x/111_zpid/");
  assert.equal(picked?.lat, 43.6);
  assert.equal(picked?.mlsNumber, "C123");
});

test("without a detail block, the home named in the URL wins", () => {
  const main = home("10 Main St, Toronto", { mlsNumber: "111" });
  assert.equal(pickMainHome([nearby, main], null, "/homedetails/x/111_zpid/")?.address, "10 Main St, Toronto");
});

test("picks nothing when the page doesn't say which home it is about", () => {
  assert.equal(pickMainHome([nearby, home("10 Main St, Toronto")], null, "/homedetails/x/"), null);
});

test("same home: unit order doesn't matter, different units and numbers do", () => {
  assert.ok(isSameHome(home("#5 - 10 Main St, Toronto"), home("10 Main St Unit 5, Toronto")));
  assert.ok(!isSameHome(home("#5 - 10 Main St, Toronto"), home("#6 - 10 Main St, Toronto")));
  assert.ok(!isSameHome(home("10 Main St, Toronto"), home("12 Main St, Toronto")));
  assert.ok(!isSameHome(home("10 5th Ave, Calgary"), home("10 6th Ave, Calgary")));
  assert.ok(!isSameHome(home(""), home("")));
});
