const OSRM_BASE = "https://router.project-osrm.org";
const OSRM_TIMEOUT_MS = 10_000;

interface OsrmRouteResponse {
  code?: string;
  routes?: Array<{
    distance: number;
    duration: number;
  }>;
}

/** Returns null only when OSRM says no road connects the two points. Any failure throws. */
export async function fetchDrivingRoute(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number,
): Promise<{ distanceM: number; durationS: number } | null> {
  const url = `${OSRM_BASE}/route/v1/driving/${fromLng},${fromLat};${toLng},${toLat}?overview=false`;
  const response = await fetch(url, {
    headers: { "User-Agent": "PropertyScout/1.0" },
    signal: AbortSignal.timeout(OSRM_TIMEOUT_MS),
  });

  if (!response.ok && response.status !== 400) {
    throw new Error(`OSRM HTTP ${response.status}`);
  }

  const data = (await response.json()) as OsrmRouteResponse;
  if (data.code === "NoRoute") return null;

  const route = data.routes?.[0];
  if (!route || !Number.isFinite(route.distance) || !Number.isFinite(route.duration)) {
    throw new Error(`OSRM returned no usable route (${data.code ?? "no code"})`);
  }
  return { distanceM: route.distance, durationS: route.duration };
}
