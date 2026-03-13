"use client";

import "mapbox-gl/dist/mapbox-gl.css";
import mapboxgl, { Marker } from "mapbox-gl";
import { useEffect, useMemo, useRef, useState } from "react";
import { Waypoint } from "@/components/map/types";
import { Button } from "@/components/ui/button";

type GeocodeFeature = {
  id: string;
  place_name: string;
  center: [number, number];
  text: string;
};

type Props = {
  waypoints: Waypoint[];
  canAddMore: boolean;
  onCreate: (input: {
    label: string;
    address: string;
    lat: number;
    lng: number;
  }) => void;
  onDrag: (id: string, lat: number, lng: number) => void;
};

const defaultCenter: [number, number] = [-79.3832, 43.6532];

export function WaypointMap({ waypoints, canAddMore, onCreate, onDrag }: Props) {
  const mapRef = useRef<mapboxgl.Map | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const markerMapRef = useRef<Record<string, Marker>>({});
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<GeocodeFeature[]>([]);
  const [selected, setSelected] = useState<GeocodeFeature | null>(null);

  useEffect(() => {
    mapboxgl.accessToken = process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? "";
  }, []);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    if (!mapboxgl.accessToken) return;

    mapRef.current = new mapboxgl.Map({
      container: containerRef.current,
      style: "mapbox://styles/mapbox/streets-v12",
      center: defaultCenter,
      zoom: 9,
    });
  }, []);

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
      <div className="rounded-lg border border-slate-200 bg-white p-3">
        <label className="mb-2 block text-sm font-medium text-slate-700">Search address</label>
        <input
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setSelected(null);
          }}
          placeholder="Search for an address"
          className="w-full rounded border border-slate-300 px-3 py-2 text-sm"
        />
        {results.length > 0 ? (
          <ul className="mt-2 max-h-48 overflow-auto rounded border border-slate-200">
            {results.map((result) => (
              <li key={result.id}>
                <button
                  type="button"
                  className="w-full border-b border-slate-200 px-3 py-2 text-left text-sm hover:bg-slate-50"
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
                label: selected.text || "Waypoint",
                address: selected.place_name,
                lng: selected.center[0],
                lat: selected.center[1],
              });
              setSelected(null);
              setQuery("");
            }}
          >
            Add waypoint
          </Button>
        </div>
      </div>
      <div ref={containerRef} className="h-[65vh] w-full rounded-lg border border-slate-200" />
    </div>
  );
}
