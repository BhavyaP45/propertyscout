"use client";

import "mapbox-gl/dist/mapbox-gl.css";
import mapboxgl, { Marker } from "mapbox-gl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LocalWaypoint } from "@/components/map/types";
import { Button } from "@/components/ui/button";

type GeocodeFeature = {
  id: string;
  place_name: string;
  center: [number, number];
  text: string;
};

type Props = {
  waypoints: LocalWaypoint[];
  canAddMore: boolean;
  onCreate: (input: LocalWaypoint) => void;
  onDrag: (id: string, lat: number, lng: number) => void;
};

const defaultCenter: [number, number] = [-79.3832, 43.6532];

export function WaypointMap({ waypoints, canAddMore, onCreate, onDrag }: Props) {
  const mapRef = useRef<mapboxgl.Map | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const markerMapRef = useRef<Record<string, Marker>>({});
  const canAddMoreRef = useRef(canAddMore);
  const onCreateRef = useRef(onCreate);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<GeocodeFeature[]>([]);
  const [selected, setSelected] = useState<GeocodeFeature | null>(null);
  const [isResolvingClick, setIsResolvingClick] = useState(false);

  useEffect(() => {
    canAddMoreRef.current = canAddMore;
  }, [canAddMore]);

  useEffect(() => {
    onCreateRef.current = onCreate;
  }, [onCreate]);

  const handleMapClick = useCallback(async (event: mapboxgl.MapMouseEvent) => {
    if (!canAddMoreRef.current) return;
    const map = mapRef.current;
    if (!map) return;

    const lng = event.lngLat.lng;
    const lat = event.lngLat.lat;
    const fallbackAddress = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;

    setIsResolvingClick(true);
    const loadingMarker = new mapboxgl.Marker({ color: "#94a3b8" })
      .setLngLat([lng, lat])
      .addTo(map);

    try {
      const url = `https://api.mapbox.com/geocoding/v5/mapbox.places/${lng},${lat}.json?access_token=${mapboxgl.accessToken}&limit=1`;
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error("Reverse geocode request failed");
      }

      const data = (await response.json()) as { features?: Array<{ place_name?: string }> };
      const address = data.features?.[0]?.place_name ?? fallbackAddress;

      onCreateRef.current({
        id: crypto.randomUUID(),
        label: "",
        address,
        lat,
        lng,
        place_type: "other",
        priority: 3,
      });
    } catch {
      onCreateRef.current({
        id: crypto.randomUUID(),
        label: "",
        address: fallbackAddress,
        lat,
        lng,
        place_type: "other",
        priority: 3,
      });
    } finally {
      loadingMarker.remove();
      setIsResolvingClick(false);
    }
  }, []);

  useEffect(() => {
    mapboxgl.accessToken = process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? "";
  }, []);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    if (!mapboxgl.accessToken) return;

    const map = new mapboxgl.Map({
      container: containerRef.current,
      style: "mapbox://styles/mapbox/streets-v12",
      center: defaultCenter,
      zoom: 9,
    });
    map.on("load", () => {
      map.on("click", handleMapClick);
      map.getCanvas().style.cursor = "crosshair";
    });
    mapRef.current = map;

    return () => {
      map.off("click", handleMapClick);
      map.remove();
      mapRef.current = null;
      markerMapRef.current = {};
    };
  }, [handleMapClick]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const existingIds = new Set(Object.keys(markerMapRef.current));
    for (const waypoint of waypoints) {
      const current = markerMapRef.current[waypoint.id];
      if (current) {
        current.setLngLat([waypoint.lng, waypoint.lat]);
        existingIds.delete(waypoint.id);
        continue;
      }

      const marker = new mapboxgl.Marker({ draggable: true })
        .setLngLat([waypoint.lng, waypoint.lat])
        .addTo(map);
      marker.on("dragend", () => {
        const lngLat = marker.getLngLat();
        onDrag(waypoint.id, lngLat.lat, lngLat.lng);
      });
      markerMapRef.current[waypoint.id] = marker;
    }

    for (const removedId of existingIds) {
      markerMapRef.current[removedId]?.remove();
      delete markerMapRef.current[removedId];
    }
  }, [waypoints, onDrag]);

  useEffect(() => {
    const timeout = setTimeout(async () => {
      if (query.trim().length < 3 || !mapboxgl.accessToken) {
        setResults([]);
        return;
      }

      const url = `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(query)}.json?autocomplete=true&limit=5&access_token=${mapboxgl.accessToken}&country=CA`;
      const response = await fetch(url);
      const data = (await response.json()) as { features?: GeocodeFeature[] };
      setResults(data.features ?? []);
    }, 250);

    return () => clearTimeout(timeout);
  }, [query]);

  const canSaveSelection = useMemo(() => selected && canAddMore, [selected, canAddMore]);

  return (
    <div className="space-y-3">
      <div className="rounded-lg border border-[#E8E6EF] bg-white p-3">
        <label className="mb-2 block text-sm font-medium text-ps-slate">Search address</label>
        <input
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setSelected(null);
          }}
          placeholder="Search for an address"
          className="w-full rounded border border-[#E8E6EF] px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-grape-pale"
        />
        {results.length > 0 ? (
          <ul className="mt-2 max-h-48 overflow-auto rounded border border-[#E8E6EF]">
            {results.map((result) => (
              <li key={result.id}>
                <button
                  type="button"
                  className="w-full border-b border-[#E8E6EF] px-3 py-2 text-left text-sm hover:bg-cloud"
                  onClick={() => {
                    setSelected(result);
                    mapRef.current?.flyTo({ center: result.center, zoom: 13 });
                    setResults([]);
                    setQuery(result.place_name);
                  }}
                >
                  {result.place_name}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="mt-3">
          <Button
            type="button"
            disabled={!canSaveSelection}
            onClick={() => {
              if (!selected) return;
              onCreate({
                id: crypto.randomUUID(),
                label: selected.text || "Waypoint",
                address: selected.place_name,
                lng: selected.center[0],
                lat: selected.center[1],
                place_type: "other",
                priority: 3,
              });
              setSelected(null);
              setQuery("");
            }}
          >
            Add waypoint
          </Button>
        </div>
      </div>
      <div ref={containerRef} className="h-[65vh] w-full rounded-lg border border-[#E8E6EF]" />
      {isResolvingClick ? (
        <p className="text-xs text-mist">Resolving address for clicked location...</p>
      ) : null}
    </div>
  );
}
