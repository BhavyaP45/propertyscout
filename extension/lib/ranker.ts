import type { ScoreResult } from "../types/score";

/**
 * Learns how much each factor matters to one person from "which would you rather live in?" picks.
 * P(A preferred to B) = sigmoid(weights . (A - B)), with the formula's own weights as the prior.
 */
export interface Feature {
  key: string;
  value: number;
  /** Share of the formula score, so the bases of one listing add up to 1. */
  base: number;
}

export interface RankerSettings {
  /** How decisive the formula is assumed to be before any picks. */
  scale: number;
  /**
   * Candidate strengths for holding the weights to the formula. Infinity means "keep the formula".
   * Each person's own picks decide how much each candidate counts.
   */
  holds: number[];
}

export interface Fit {
  weights: number[];
  /** Uncertainty of the weights under the best-supported candidate that is allowed to move. */
  covariance: number[][];
  /** Share of belief (0 to 1) that the formula needs no change. */
  formulaBelief: number;
}

/** Chosen on simulated tuning users only, kept separate from the simulated test users. */
export const RANKER_SETTINGS: RankerSettings = { scale: 10, holds: [0.03, 0.1, 0.3, 1, Infinity] };

/** Every factor is "more is better" (avoid is already flipped), so weights stay above zero. */
const MIN_WEIGHT_SHARE = 0.01;

const dot = (a: number[], b: number[]) => a.reduce((sum, value, i) => sum + value * b[i]!, 0);
const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));

export function featuresOf(result: ScoreResult): Feature[] {
  const half = (group: string, rows: Array<{ name: string; value: number; weight: number }>): Feature[] => {
    const total = rows.reduce((sum, row) => sum + row.weight, 0);
    // The formula gives a flat 25 of 50 when a half is empty. Kept as a constant so both scores agree.
    if (total === 0) return [{ key: `${group}:none`, value: 0.5, base: 0.5 }];
    const used = new Map<string, number>();
    return rows.map((row) => {
      const count = (used.get(row.name) ?? 0) + 1;
      used.set(row.name, count);
      return { key: `${group}:${row.name}${count > 1 ? `#${count}` : ""}`, value: row.value, base: (0.5 * row.weight) / total };
    });
  };
  return [
    ...half("commute", result.waypointProximity.waypoints.map((w) => ({ name: w.label, value: w.commuteScore, weight: w.effectiveWeight }))),
    ...half("amenity", result.amenities.categories.map((c) => ({
      name: c.direction === "avoid" ? `${c.category}:avoid` : c.category, value: c.categoryScore, weight: c.importanceWeight,
    }))),
  ].sort((a, b) => a.key.localeCompare(b.key));
}

/** Inverse and log-determinant of a symmetric positive-definite matrix. */
function invert(matrix: number[][]): { inverse: number[][]; logDet: number } {
  const n = matrix.length;
  const rows = matrix.map((row, i) => [...row, ...row.map((_, j) => (i === j ? 1 : 0))]);
  let logDet = 0;
  for (let col = 0; col < n; col++) {
    const lead = rows[col]![col]!;
    if (!(lead > 1e-12)) throw new Error("Ranker matrix cannot be inverted");
    logDet += Math.log(lead);
    const pivot = rows[col]!;
    for (let j = 0; j < 2 * n; j++) pivot[j]! /= lead;
    for (let r = 0; r < n; r++) {
      const factor = rows[r]![col]!;
      if (r === col || factor === 0) continue;
      for (let j = 0; j < 2 * n; j++) rows[r]![j]! -= factor * pivot[j]!;
    }
  }
  return { inverse: rows.map((row) => row.slice(n)), logDet };
}

/** Bayesian logistic regression with one fixed hold, solved by Newton steps with positive weights. */
function fitWithHold(prior: number[], differences: number[][], hold: number) {
  const n = prior.length;
  const floor = prior.map((p) => p * MIN_WEIGHT_SHARE);
  const loss = (w: number[]) => {
    let total = 0;
    for (const d of differences) total += Math.log1p(Math.exp(-dot(w, d)));
    for (let i = 0; i < n; i++) total += (hold / 2) * (w[i]! - prior[i]!) ** 2;
    return total;
  };
  const slopes = (w: number[]) => {
    const gradient = w.map((x, i) => hold * (x - prior[i]!));
    const h = prior.map((_, i) => prior.map((__, j) => (i === j ? hold : 0)));
    for (const d of differences) {
      const p = sigmoid(dot(w, d));
      for (let i = 0; i < n; i++) {
        gradient[i]! -= (1 - p) * d[i]!;
        for (let j = 0; j < n; j++) h[i]![j]! += p * (1 - p) * d[i]! * d[j]!;
      }
    }
    return { gradient, h };
  };

  let weights = [...prior];
  let current = loss(weights);
  for (let round = 0; round < 60; round++) {
    const { gradient, h } = slopes(weights);
    const step = prior.map(() => 0);
    for (let sweep = 0; sweep < 30; sweep++) {
      let moved = 0;
      for (let i = 0; i < n; i++) {
        const next = Math.max(floor[i]! - weights[i]!, step[i]! - (gradient[i]! + dot(h[i]!, step)) / h[i]![i]!);
        moved = Math.max(moved, Math.abs(next - step[i]!));
        step[i] = next;
      }
      if (moved < 1e-7) break;
    }
    let size = 1;
    let next = weights.map((x, i) => x + step[i]!);
    let value = loss(next);
    while (value > current && size > 1e-6) {
      size /= 2;
      next = weights.map((x, i) => x + size * step[i]!);
      value = loss(next);
    }
    if (!(value < current - 1e-9)) break;
    weights = next;
    current = value;
  }
  const { inverse, logDet } = invert(slopes(weights).h);
  // Laplace approximation of how well this hold explains the picks, penalising needless freedom.
  return { weights, covariance: inverse, evidence: -current + (n / 2) * Math.log(hold) - logDet / 2 };
}

/** Weights after the picks, averaged over the candidate holds. `differences` holds winner minus loser. */
export function fitWeights(base: number[], differences: number[][], settings: RankerSettings = RANKER_SETTINGS): Fit {
  if (differences.some((d) => d.length !== base.length || d.some((x) => !Number.isFinite(x)))) {
    throw new Error("Ranker picks do not match the current factors");
  }
  const prior = base.map((b) => b * settings.scale);
  const moving = settings.holds.filter((hold) => hold !== Infinity).map((hold) => fitWithHold(prior, differences, hold));
  if (!moving.length) throw new Error("Ranker needs at least one finite hold");
  const candidates = moving.map(({ weights, evidence }) => ({ weights, evidence }));
  const keepsFormula = settings.holds.includes(Infinity);
  if (keepsFormula) {
    const evidence = -differences.reduce((sum, d) => sum + Math.log1p(Math.exp(-dot(prior, d))), 0);
    candidates.push({ weights: prior, evidence });
  }
  const top = Math.max(...candidates.map((c) => c.evidence));
  const odds = candidates.map((c) => Math.exp(c.evidence - top));
  const total = odds.reduce((sum, x) => sum + x, 0);
  return {
    weights: prior.map((_, i) => candidates.reduce((sum, c, k) => sum + (odds[k]! / total) * c.weights[i]!, 0)),
    covariance: moving.reduce((a, b) => (b.evidence > a.evidence ? b : a)).covariance,
    formulaBelief: keepsFormula ? odds.at(-1)! / total : 0,
  };
}

export function weightedScore(weights: number[], values: number[]): number {
  return (100 * dot(weights, values)) / weights.reduce((sum, x) => sum + x, 0);
}

/** How much one answer about this pair is expected to teach the model: unsure outcome, unsure weights. */
export function pairInformation(fit: Fit, difference: number[]): number {
  const p = sigmoid(dot(fit.weights, difference));
  const uncertainty = dot(difference, fit.covariance.map((row) => dot(row, difference)));
  return 0.5 * Math.log1p(p * (1 - p) * uncertainty);
}
