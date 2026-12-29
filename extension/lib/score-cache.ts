import type { ListingSummary, ScoreResult } from "../types/score";

interface CachedScore {
  result: ScoreResult;
  timestamp: number;
}

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

export async function getCachedScore(key: string): Promise<ScoreResult | null> {
  const cacheKey = `score:${key}`;
  const data = await chrome.storage.local.get(cacheKey);
  const cached = data[cacheKey] as CachedScore | undefined;
  if (!cached) return null;
  if (Date.now() - cached.timestamp > CACHE_TTL_MS) {
    await chrome.storage.local.remove(cacheKey);
    return null;
  }
  return cached.result;
}

export async function setCachedScore(key: string, result: ScoreResult): Promise<void> {
  const cacheKey = `score:${key}`;
  await chrome.storage.local.set({
    [cacheKey]: { result, timestamp: Date.now() } satisfies CachedScore,
  });
}

/** Keeps the original timestamp, so asking for a summary does not extend the score's life. */
export async function addSummaryToCachedScore(key: string, summary: ListingSummary): Promise<void> {
  const cacheKey = `score:${key}`;
  const cached = (await chrome.storage.local.get(cacheKey))[cacheKey] as CachedScore | undefined;
  if (!cached) return;
  await chrome.storage.local.set({ [cacheKey]: { ...cached, result: { ...cached.result, summary } } });
}

export async function clearScoreCache(): Promise<void> {
  const stored = await chrome.storage.local.get(null);
  const scoreKeys = Object.keys(stored).filter((key) => key.startsWith("score:"));

  if (scoreKeys.length > 0) {
    await chrome.storage.local.remove(scoreKeys);
  }
}
