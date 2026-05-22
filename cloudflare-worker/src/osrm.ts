const OSRM_BASE = "https://router.project-osrm.org";
const OSRM_TIMEOUT_MS = 10_000;

interface OsrmRouteResponse {
  routes?: Array<{
    distance: number;
    duration: number;
  }>;
}

export async function fetchDrivingRoute(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number,
): Promise<{ distanceM: number; durationS: number } | null> {
  const url = `${OSRM_BASE}/route/v1/driving/${fromLng},${fromLat};${toLng},${toLat}?overview=false`;

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), OSRM_TIMEOUT_MS);
    let response: Response;
    try {
      response = await fetch(url, {
        headers: { "User-Agent": "PropertyScout/1.0" },
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timeoutId);
    }

    if (!response.ok) {
      console.log(`[osrm] route failed: ${response.status} ${response.statusText} url=${url}`);
      return null;
    }

    const data = (await response.json()) as OsrmRouteResponse;
    const route = data.routes?.[0];
    if (!route || !Number.isFinite(route.distance) || !Number.isFinite(route.duration)) {
      return null;
    }

    return { distanceM: route.distance, durationS: route.duration };
  } catch (error) {
    const msg = error instanceof Error ? error.message : "unknown error";
    console.log(`[osrm] route error: ${msg}`);
    return null;
  }
}
