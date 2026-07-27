"use client";

import dynamic from "next/dynamic";
import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { LocalWaypoint, Waypoint } from "@/components/map/types";
import { WaypointPanel } from "@/components/map/waypoint-panel";
import { Button } from "@/components/ui/button";
import { clearExtensionScoreCache } from "@/lib/extension-bridge";

const WaypointMap = dynamic(
  () => import("@/components/map/waypoint-map").then((module) => module.WaypointMap),
  { ssr: false },
);

type Mode = "onboarding" | "edit";

type Props = {
  initialWaypoints: Waypoint[];
  mode?: Mode;
  onSuccess?: string;
};

const getDefaultLabel = (address: string): string => {
  const street = address.split(",")[0]?.trim() ?? "";
  return street || "Unnamed";
};

export function WaypointManager({
  initialWaypoints,
  mode = "onboarding",
  onSuccess,
}: Props) {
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
  const redirectTarget = onSuccess ?? (mode === "edit" ? "/dashboard?waypointsSaved=1" : "/onboarding/preferences");
  const ctaLabel = mode === "edit" ? "Save Changes" : "Save & Continue";

  const updateWaypoint = useCallback((id: string, update: Partial<LocalWaypoint>) => {
    setWaypoints((previous) =>
      previous.map((waypoint) => (waypoint.id === id ? { ...waypoint, ...update } : waypoint)),
    );
  }, []);

  const removeWaypoint = useCallback((id: string) => {
    setWaypoints((previous) => previous.filter((waypoint) => waypoint.id !== id));
  }, []);

  const handleCreate = useCallback((payload: LocalWaypoint) => {
    setWaypoints((previous) => [...previous, payload]);
  }, []);

  const handleDrag = useCallback((id: string, lat: number, lng: number) => {
    updateWaypoint(id, { lat, lng });
  }, [updateWaypoint]);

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
            label: waypoint.label.trim() || getDefaultLabel(waypoint.address),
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

      await clearExtensionScoreCache();
      router.push(redirectTarget);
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
        onCreate={handleCreate}
        onDrag={handleDrag}
      />
      <div className="space-y-3">
        <p className="text-sm text-slate-600">
          Add up to 10 waypoints.
          {mode === "onboarding" ? " At least one waypoint is required to continue." : ""}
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
          {isSaving ? "Saving..." : ctaLabel}
        </Button>
      </div>
    </div>
  );
}
