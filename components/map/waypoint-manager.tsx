"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { LocalWaypoint, Waypoint } from "@/components/map/types";
import { WaypointPanel } from "@/components/map/waypoint-panel";
import { Button } from "@/components/ui/button";

const WaypointMap = dynamic(
  () => import("@/components/map/waypoint-map").then((module) => module.WaypointMap),
  { ssr: false },
);

export function WaypointManager({ initialWaypoints }: { initialWaypoints: Waypoint[] }) {
  const router = useRouter();
  const [waypoints, setWaypoints] = useState<LocalWaypoint[]>(
    initialWaypoints.map((waypoint) => ({
      id: crypto.randomUUID(),
      label: waypoint.label,
      address: waypoint.address,
      lat: waypoint.lat,
      lng: waypoint.lng,
      place_type: waypoint.place_type,
      priority: waypoint.priority,
    })),
  );
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const updateWaypoint = (id: string, update: Partial<LocalWaypoint>) => {
    setWaypoints((previous) =>
      previous.map((waypoint) => (waypoint.id === id ? { ...waypoint, ...update } : waypoint)),
    );
  };

  const removeWaypoint = (id: string) => {
    setWaypoints((previous) => previous.filter((waypoint) => waypoint.id !== id));
  };

  const handleConfirm = async () => {
    setIsSaving(true);
    setSaveError(null);

    try {
      const response = await fetch("/api/waypoints", {
        method: "PUT",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          waypoints: waypoints.map((waypoint) => ({
            label: waypoint.label.trim() || "Unnamed",
            address: waypoint.address,
            lat: waypoint.lat,
            lng: waypoint.lng,
            place_type: waypoint.place_type,
            priority: waypoint.priority,
          })),
        }),
      });

      if (!response.ok) {
        const body = await response.json().catch(() => ({ error: "Request failed" }));
        throw new Error(body.error ?? "Could not save waypoints.");
      }

      const savedWaypoints = (await response.json().catch(() => [])) as Array<unknown>;
      if (savedWaypoints.length !== waypoints.length) {
        throw new Error("Waypoint save verification failed. Please try again.");
      }

      router.push("/onboarding/preferences");
      router.refresh();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Something went wrong. Please try again.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
      <WaypointMap
        waypoints={waypoints}
        canAddMore={waypoints.length < 10}
        onCreate={(payload) => setWaypoints((previous) => [...previous, payload])}
        onDrag={(id, lat, lng) => updateWaypoint(id, { lat, lng })}
      />
      <div className="space-y-3">
        <p className="text-sm text-slate-600">
          Add up to 10 waypoints. At least one waypoint is required to continue.
        </p>
        <WaypointPanel
          waypoints={waypoints}
          onUpdate={updateWaypoint}
          onDelete={removeWaypoint}
        />
        {saveError ? <p className="text-sm text-rose-600">{saveError}</p> : null}
        <Button
          disabled={waypoints.length < 1 || isSaving}
          onClick={handleConfirm}
        >
          {isSaving ? "Saving..." : "Confirm & Save"}
        </Button>
      </div>
    </div>
  );
}
