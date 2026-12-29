import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildCombinedOverpassQuery,
  classifyElementsForFactor,
  fetchAmenitiesForFactors,
  queryOverpass,
  type ProcessedFactor,
} from "./overpass";
import { calculateAmenityScore } from "./scoring";

const PARK_FACTOR: ProcessedFactor = {
  category: "park",
  importance: "high",
  notes: "Nearby parks",
  osm_tags: [{ key: "leisure", value: "park" }],
  search_radius_m: 2_000,
};

const SCHOOL_FACTOR: ProcessedFactor = {
  category: "schools",
  importance: "critical",
  notes: "Nearby schools",
  osm_tags: [{ key: "amenity", value: "school" }],
  search_radius_m: 3_000,
};

function jsonResponse(elements: unknown[] = []): Response {
  return Response.json({ elements });
}

function createCache(): { cache: KVNamespace; store: Map<string, string> } {
  const store = new Map<string, string>();
  const cache = {
    get: vi.fn(async (key: string, type?: string) => {
      const value = store.get(key);
      if (value === undefined) return null;
      return type === "json" ? JSON.parse(value) : value;
    }),
    put: vi.fn(async (key: string, value: string) => {
      store.set(key, value);
    }),
  } as unknown as KVNamespace;
  return { cache, store };
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("combined Overpass queries", () => {
  it("batches category filters into one query", () => {
    const query = buildCombinedOverpassQuery(50.875, -113.966, [PARK_FACTOR, SCHOOL_FACTOR]);

    expect(query.match(/\[out:json\]/g)).toHaveLength(1);
    expect(query).toContain('node["leisure"="park"](around:2000,50.875,-113.966);');
    expect(query).toContain('way["amenity"="school"](around:3000,50.875,-113.966);');
    expect(query).toContain("out center body;");
  });

  it("classifies the shared payload by tags and radius", () => {
    const elements = [
      { id: 1, lat: 50.876, lon: -113.966, tags: { leisure: "park", name: "Close Park" } },
      { id: 2, lat: 51.1, lon: -113.966, tags: { leisure: "park", name: "Far Park" } },
      { id: 3, lat: 50.876, lon: -113.966, tags: { amenity: "school", name: "School" } },
    ];

    const parks = classifyElementsForFactor(elements, 50.875, -113.966, PARK_FACTOR);

    expect(parks).toHaveLength(1);
    expect(parks[0]?.name).toBe("Close Park");
  });
});

describe("mirror failover", () => {
  it("moves to the next mirror after a rate limit", async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("rate limited", { status: 429 }))
      .mockResolvedValueOnce(jsonResponse());

    const result = await queryOverpass("query", {
      endpoints: ["https://rate-limited.test", "https://healthy.test"],
      fetchImpl,
      perMirrorTimeoutMs: 50,
      overallBudgetMs: 200,
    });

    expect(result.endpoint).toBe("https://healthy.test");
    expect(result.attempts).toBe(2);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("aborts a hanging mirror within the configured budget", async () => {
    vi.useFakeTimers();
    const fetchImpl = vi.fn<typeof fetch>((_input, init) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
      });
    });

    const result = queryOverpass("query", {
      endpoints: ["https://hanging.test"],
      fetchImpl,
      perMirrorTimeoutMs: 50,
      overallBudgetMs: 50,
    });
    const rejection = expect(result).rejects.toThrow("budget exhausted");
    await vi.advanceTimersByTimeAsync(50);

    await rejection;
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});

describe("partial answers", () => {
  it("does not accept a 200 answer that Overpass marks as cut short", async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ elements: [], remark: "runtime error: Query timed out in \"query\"" }))
      .mockResolvedValueOnce(jsonResponse([{ id: 1 }]));
    const result = await queryOverpass("query", { endpoints: ["https://partial.test", "https://whole.test"], fetchImpl });
    expect(result.endpoint).toBe("https://whole.test");
  });
});

describe("amenity caching", () => {
  it("serves repeated lookups from KV", async () => {
    const { cache } = createCache();
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse([{ id: 1, lat: 50.876, lon: -113.966, tags: { leisure: "park", name: "Close Park" } }]),
    );

    const first = await fetchAmenitiesForFactors(50.875, -113.966, [PARK_FACTOR], {
      cache,
      endpoints: ["https://healthy-cache.test"],
      fetchImpl,
    });
    const second = await fetchAmenitiesForFactors(50.875, -113.966, [PARK_FACTOR], {
      cache,
      endpoints: ["https://healthy-cache.test"],
      fetchImpl,
    });

    expect(first[0]?.status).toBe("success");
    expect(second).toEqual(first);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("falls back to stale KV data when every mirror fails", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    const { cache } = createCache();
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse([{ id: 1, lat: 50.876, lon: -113.966, tags: { leisure: "park", name: "Close Park" } }]),
      )
      .mockResolvedValueOnce(new Response("unavailable", { status: 503 }));

    const first = await fetchAmenitiesForFactors(50.875, -113.966, [PARK_FACTOR], {
      cache,
      endpoints: ["https://stale-cache.test"],
      fetchImpl,
    });
    vi.setSystemTime(new Date("2026-01-02T01:00:00Z"));
    const stale = await fetchAmenitiesForFactors(50.875, -113.966, [PARK_FACTOR], {
      cache,
      endpoints: ["https://stale-cache.test"],
      fetchImpl,
    });

    expect(stale).toEqual(first.map((result) => ({ ...result, staleSince: "2026-01-01T00:00:00.000Z" })));
    expect(stale[0]?.status).toBe("success");
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("returns explicit category errors when no cache or mirror is available", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(new Response("unavailable", { status: 503 }));

    const results = await fetchAmenitiesForFactors(50.875, -113.966, [PARK_FACTOR, SCHOOL_FACTOR], {
      endpoints: ["https://unavailable.test"],
      fetchImpl,
    });

    expect(results).toHaveLength(2);
    expect(results.every((result) => result.status === "error")).toBe(true);
  });
});

describe("avoid preferences", () => {
  const bars = (direction: "near" | "avoid" | undefined, distances: number[]) =>
    calculateAmenityScore([
      {
        category: "pub_bar",
        label: "Pub Bar",
        importance: "high",
        direction,
        searchRadiusM: 1_000,
        status: "success",
        amenities: distances.map((straightLineDistanceM) => ({ name: "Bar", straightLineDistanceM })),
      },
    ]).score;

  it("rewards distance from places the user wants to avoid", () => {
    expect(bars("avoid", [])).toBe(50);
    expect(bars("avoid", [0, 0])).toBe(0);
    expect(bars("avoid", [900])).toBeGreaterThan(bars("avoid", [100]));
  });

  it("treats profiles saved without a direction as near", () => {
    expect(bars(undefined, [100, 200])).toBe(bars("near", [100, 200]));
  });

  it("does not serve a cached near result after the user switches to avoid", async () => {
    const { cache } = createCache();
    const options = {
      cache,
      endpoints: ["https://direction-cache.test"],
      fetchImpl: vi.fn<typeof fetch>().mockImplementation(async () => jsonResponse()),
    };
    await fetchAmenitiesForFactors(50.875, -113.966, [PARK_FACTOR], options);
    const [result] = await fetchAmenitiesForFactors(50.875, -113.966, [{ ...PARK_FACTOR, direction: "avoid" }], options);
    expect(result?.direction).toBe("avoid");
  });
});

describe("scoring compatibility", () => {
  it("continues to count unavailable categories as zero", () => {
    const result = calculateAmenityScore([
      {
        category: "park",
        label: "Park",
        importance: "high",
        searchRadiusM: 2_000,
        status: "error",
        amenities: [],
        error: "Overpass unavailable",
      },
    ]);

    expect(result.score).toBe(0);
    expect(result.categories[0]).toMatchObject({ status: "error", categoryScore: 0 });
  });
});
