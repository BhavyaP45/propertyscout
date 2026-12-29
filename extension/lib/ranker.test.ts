/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import type { ScoreResult } from "../types/score";
import { featuresOf, fitWeights, pairInformation, weightedScore } from "./ranker.ts";
import { MIN_PICKS, gradeChecks, nextQuestion, personalScore, usablePicks, type Pick, type TasteListing } from "./taste.ts";

const result = (commute: number[], amenities: number[], avoid = false): ScoreResult => ({
  score: 0,
  waypointProximity: { score: 0, waypoints: commute.map((s, i) => ({ label: "Office", placeType: "work", priority: 5, drivingDurationS: 600, drivingDistanceM: 1, commuteScore: s, effectiveWeight: i + 1 })) },
  amenities: { score: 0, categories: amenities.map((s, i) => ({ category: `c${i}`, label: `C${i}`, importance: "high", ...(avoid ? { direction: "avoid" as const } : {}), importanceWeight: 0.7, searchRadiusM: 1000, expectedCount: 1, foundCount: 1, categoryScore: s, status: "success", topAmenities: [] })) },
});
const listing = (id: string, scores: [number, number], savedAt = 1): TasteListing => ({
  id, address: id, savedAt, facts: [], features: scores.map((value, i) => ({ key: `f${i}`, value, base: 0.5 })),
});
const pick = (a: TasteListing, b: TasteListing, winner: Pick["winner"], at: number, check = false): Pick => ({ a, b, winner, check, at });
const scoreOf = (r: ScoreResult) => { const f = featuresOf(r); return weightedScore(f.map((x) => x.base), f.map((x) => x.value)); };

test("starting weights give the same score as the formula", () => {
  // commute (0.2*1 + 0.8*2)/3 = 0.6 -> 30, amenities (0.5 + 1)/2 = 0.75 -> 37.5
  assert.ok(Math.abs(scoreOf(result([0.2, 0.8], [0.5, 1])) - 67.5) < 1e-9);
});

test("an empty half scores 25 of 50, as in the formula", () => {
  assert.ok(Math.abs(scoreOf(result([], [1])) - 75) < 1e-9);
});

test("two saved places with the same label stay separate, and avoid gets its own factor", () => {
  const keys = featuresOf(result([0.1, 0.2], [1], true)).map((f) => f.key);
  assert.deepEqual(keys, ["amenity:c0:avoid", "commute:Office", "commute:Office#2"]);
});

test("no picks leaves the formula unchanged", () => {
  const { weights } = fitWeights([0.7, 0.3], []);
  assert.ok(Math.abs(weights[0]! / weights[1]! - 7 / 3) < 1e-9);
});

test("picks move weight to the factor the person follows, and weights stay positive", () => {
  const { weights, formulaBelief } = fitWeights([0.5, 0.5], Array.from({ length: 30 }, () => [0.4, -0.5]));
  assert.ok(weights[0]! > 2 * weights[1]!);
  assert.ok(weights[1]! > 0);
  assert.ok(formulaBelief < 0.05);
});

test("the fit is at a minimum of its own loss", () => {
  const settings = { scale: 10, holds: [0.3] };
  const picks = [[0.4, -0.5, 0.1], [0.2, -0.1, -0.3], [-0.1, 0.3, 0.2], [0.6, -0.2, 0.1]];
  const base = [0.4, 0.3, 0.3];
  const loss = (w: number[]) => picks.reduce((s, d) => s + Math.log1p(Math.exp(-d.reduce((t, x, i) => t + x * w[i]!, 0))), 0)
    + 0.15 * w.reduce((s, x, i) => s + (x - 10 * base[i]!) ** 2, 0);
  const { weights } = fitWeights(base, picks, settings);
  for (let i = 0; i < 3; i++) for (const nudge of [-0.05, 0.05]) {
    assert.ok(loss(weights) <= loss(weights.map((w, k) => (k === i ? w + nudge : w))) + 1e-9);
  }
});

test("mismatched or broken picks throw instead of being guessed at", () => {
  assert.throws(() => fitWeights([0.5, 0.5], [[1]]), /do not match/);
  assert.throws(() => fitWeights([0.5, 0.5], [[1, Number.NaN]]), /do not match/);
});

test("a close pair with a real trade-off teaches more than an obvious one", () => {
  const fit = fitWeights([0.5, 0.5], []);
  assert.ok(pairInformation(fit, [0.8, -0.8]) > pairInformation(fit, [0.8, 0.8]));
});

test("personal score waits for enough picks and ignores picks made with other preferences", () => {
  const good = listing("a", [0.9, 0.1]), bad = listing("b", [0.1, 0.9]);
  const picks = Array.from({ length: MIN_PICKS }, (_, i) => pick(good, bad, "a", i));
  assert.equal(personalScore(good.features, picks.slice(1)), null);
  const personal = personalScore(good.features, picks);
  assert.ok(personal && "score" in personal && personal.score > 60);
  const other = good.features.map((f) => ({ ...f, key: `new ${f.key}` }));
  assert.equal(usablePicks(picks, other).length, 0);
  assert.equal(personalScore(other, picks), null);
});

test("questions never repeat, every third is a random check, and they run out", () => {
  const pool = [listing("a", [0.1, 0.9]), listing("b", [0.9, 0.1]), listing("c", [0.5, 0.4]), listing("d", [0.2, 0.3])];
  const picks: Pick[] = [];
  const seen = new Set<string>(), checks: boolean[] = [];
  for (let q = nextQuestion(pool, picks); q; q = nextQuestion(pool, picks)) {
    seen.add([q.a.id, q.b.id].sort().join());
    checks.push(q.check);
    picks.push(pick(q.a, q.b, "a", picks.length, q.check));
  }
  assert.equal(seen.size, 6);
  assert.deepEqual(checks, [false, false, true, false, false, true]);
});

test("skipped pairs are not asked again and identical listings are never paired", () => {
  const a = listing("a", [0.1, 0.9]), b = listing("b", [0.9, 0.1]);
  assert.equal(nextQuestion([a, b], [pick(b, a, null, 1)]), null);
  assert.equal(nextQuestion([a, { ...a, id: "copy" }], []), null);
  assert.equal(nextQuestion([], []), null);
});

test("check questions are graded only with earlier picks", () => {
  const good = listing("a", [0.8, 0.1]), bad = listing("b", [0.1, 0.9]);
  const check = pick(good, bad, "a", 0, true);
  const later = Array.from({ length: 30 }, (_, i) => pick(good, bad, "a", i + 1));
  // The formula prefers "bad" (0.5 vs 0.45). Nothing was learned yet when the check was asked.
  assert.deepEqual(gradeChecks([...later, check]), { checks: 1, learned: 0, formula: 0, skipped: 0 });
  assert.deepEqual(gradeChecks([...later, { ...check, at: 99 }]), { checks: 1, learned: 1, formula: 0, skipped: 0 });
});
