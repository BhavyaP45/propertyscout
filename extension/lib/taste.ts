import type { ScoreResult } from "../types/score";
import { featuresOf, fitWeights, pairInformation, weightedScore, type Feature } from "./ranker.ts";

export interface TasteListing {
  id: string;
  address: string;
  savedAt: number;
  features: Feature[];
  /** What the person sees when comparing, one line per factor. */
  facts: string[];
}

export interface Pick {
  a: { id: string; features: Feature[] };
  b: { id: string; features: Feature[] };
  /** null means "too close to call". */
  winner: "a" | "b" | null;
  /** Chosen at random rather than by the model, so it can fairly grade the model. */
  check: boolean;
  at: number;
}

export interface Question {
  a: TasteListing;
  b: TasteListing;
  check: boolean;
}

export type Personal = { score: number; picks: number } | { error: string };

export const MIN_PICKS = 20;
const MAX_LISTINGS = 60;
const LISTING_PREFIX = "tasteListing:";
const PICKS_KEY = "tastePicks";

const values = (features: Feature[]) => features.map((f) => f.value);
const minus = (a: number[], b: number[]) => a.map((x, i) => x - b[i]!);
const differs = (d: number[]) => d.some((x) => Math.abs(x) > 1e-9);
const factorKey = (features: Feature[]) => features.map((f) => f.key).join("|");
const pairKey = (a: string, b: string) => [a, b].sort().join("|");

export function toTasteListing(id: string, address: string, result: ScoreResult, savedAt = Date.now()): TasteListing {
  return {
    id,
    address,
    savedAt,
    features: featuresOf(result),
    facts: [
      ...result.waypointProximity.waypoints.map((w) =>
        `${w.label}: ${w.drivingDurationS === null ? "no route" : `${Math.round(w.drivingDurationS / 60)} min drive`}`),
      ...result.amenities.categories.map((c) => {
        const nearest = c.topAmenities[0];
        const found = nearest ? `nearest ${Math.round(nearest.straightLineDistanceM)} m` : `none within ${c.searchRadiusM} m`;
        return `${c.direction === "avoid" ? "Avoid " : ""}${c.label}: ${found}`;
      }),
    ],
  };
}

/** Picks made with the same factors as now. Older ones cannot be compared, so callers show how many were left out. */
export function usablePicks(picks: Pick[], features: Feature[]): Pick[] {
  const key = factorKey(features);
  return picks.filter((p) => factorKey(p.a.features) === key && factorKey(p.b.features) === key);
}

function winnerMinusLoser(pick: Pick): number[] {
  const d = minus(values(pick.a.features), values(pick.b.features));
  return pick.winner === "a" ? d : d.map((x) => -x);
}

export function personalScore(features: Feature[], picks: Pick[]): Personal | null {
  const decided = usablePicks(picks, features).filter((p) => p.winner);
  if (decided.length < MIN_PICKS) return null;
  const { weights } = fitWeights(features.map((f) => f.base), decided.map(winnerMinusLoser));
  return { score: Math.round(weightedScore(weights, values(features))), picks: decided.length };
}

/** Two of every three questions are the most useful pair for learning. The third is a random check. */
export function nextQuestion(listings: TasteListing[], picks: Pick[], random: () => number = Math.random): Question | null {
  const newest = [...listings].sort((x, y) => y.savedAt - x.savedAt);
  if (!newest.length) return null;
  const pool = newest.filter((l) => factorKey(l.features) === factorKey(newest[0]!.features)).slice(0, MAX_LISTINGS);
  const usable = usablePicks(picks, pool[0]!.features);
  const decided = usable.filter((p) => p.winner);
  const asked = new Set(usable.map((p) => pairKey(p.a.id, p.b.id)));

  const pairs: Array<{ a: TasteListing; b: TasteListing; d: number[] }> = [];
  pool.forEach((a, i) => pool.slice(i + 1).forEach((b) => {
    const d = minus(values(a.features), values(b.features));
    if (differs(d) && !asked.has(pairKey(a.id, b.id))) pairs.push({ a, b, d });
  }));
  if (!pairs.length) return null;

  const check = decided.length % 3 === 2;
  let chosen = pairs[Math.floor(random() * pairs.length)]!;
  if (!check) {
    const fit = fitWeights(pool[0]!.features.map((f) => f.base), decided.map(winnerMinusLoser));
    let best = -Infinity;
    for (const pair of pairs) {
      const information = pairInformation(fit, pair.d);
      if (information > best) [best, chosen] = [information, pair];
    }
  }
  return random() < 0.5 ? { a: chosen.a, b: chosen.b, check } : { a: chosen.b, b: chosen.a, check };
}

/** Grades both scores on check questions only, each time using just the picks made before that question. */
export function gradeChecks(picks: Pick[]): { checks: number; learned: number; formula: number; skipped: number } {
  const grade = { checks: 0, learned: 0, formula: 0, skipped: 0 };
  const ordered = [...picks].sort((x, y) => x.at - y.at);
  ordered.forEach((pick, i) => {
    if (!pick.check) return;
    if (!pick.winner) { grade.skipped++; return; }
    const base = pick.a.features.map((f) => f.base);
    const earlier = usablePicks(ordered.slice(0, i), pick.a.features).filter((p) => p.winner);
    const { weights } = fitWeights(base, earlier.map(winnerMinusLoser));
    const d = winnerMinusLoser(pick);
    const right = (w: number[]) => {
      const margin = w.reduce((sum, x, k) => sum + x * d[k]!, 0);
      return Math.abs(margin) < 1e-9 ? 0.5 : Number(margin > 0);
    };
    grade.checks++;
    grade.learned += right(weights);
    grade.formula += right(base);
  });
  return grade;
}

export async function saveTasteListing(listing: TasteListing): Promise<void> {
  await chrome.storage.local.set({ [LISTING_PREFIX + listing.id]: listing });
}

export async function loadTaste(): Promise<{ listings: TasteListing[]; picks: Pick[] }> {
  const stored = await chrome.storage.local.get(null);
  return {
    listings: Object.keys(stored).filter((k) => k.startsWith(LISTING_PREFIX)).map((k) => stored[k] as TasteListing),
    picks: (stored[PICKS_KEY] as Pick[] | undefined) ?? [],
  };
}

export async function savePicks(picks: Pick[]): Promise<void> {
  await chrome.storage.local.set({ [PICKS_KEY]: picks });
}
