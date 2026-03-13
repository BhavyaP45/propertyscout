"use client";

import dynamic from "next/dynamic";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { apiClient } from "@/lib/api/client";
import { Waypoint } from "@/components/map/types";
import { WaypointPanel } from "@/components/map/waypoint-panel";
import { Button } from "@/components/ui/button";

const WaypointMap = dynamic(
  () => import("@/components/map/waypoint-map").then((module) => module.WaypointMap),
  { ssr: false },
);

const waypointsKey = ["waypoints"];

export function WaypointManager({ initialWaypoints }: { initialWaypoints: Waypoint[] }) {
  const router = useRouter();
  const queryClient = useQueryClient();

  const { data: waypoints = [] } = useQuery({
    queryKey: waypointsKey,
    queryFn: apiClient.listWaypoints,
    initialData: initialWaypoints,
  });

  const createMutation = useMutation({
    mutationFn: apiClient.createWaypoint,
    onSuccess: (newWaypoint) => {
      queryClient.setQueryData<Waypoint[]>(waypointsKey, (current = []) => [...current, newWaypoint]);
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<Waypoint> }) =>
      apiClient.updateWaypoint(id, data),
    onMutate: async ({ id, data }) => {
      await queryClient.cancelQueries({ queryKey: waypointsKey });
      const previous = queryClient.getQueryData<Waypoint[]>(waypointsKey) ?? [];
      queryClient.setQueryData<Waypoint[]>(
        waypointsKey,
        previous.map((waypoint) => (waypoint.id === id ? { ...waypoint, ...data } : waypoint)),
      );
      return { previous };
    },
    onError: (_err, _variables, context) => {
      if (context?.previous) {
        queryClient.setQueryData(waypointsKey, context.previous);
      }
    },
  });

  const deleteMutation = useMutation({
    mutationFn: apiClient.deleteWaypoint,
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: waypointsKey });
      const previous = queryClient.getQueryData<Waypoint[]>(waypointsKey) ?? [];
      queryClient.setQueryData<Waypoint[]>(
        waypointsKey,
        previous.filter((waypoint) => waypoint.id !== id),
      );
      return { previous };
    },
    onError: (_err, _id, context) => {
      if (context?.previous) {
        queryClient.setQueryData(waypointsKey, context.previous);
      }
    },
  });

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
      <WaypointMap
        waypoints={waypoints}
        canAddMore={waypoints.length < 10}
        onCreate={(payload) =>
          createMutation.mutate({
            ...payload,
            place_type: "other",
            priority: 3,
          })
        }
        onDrag={(id, lat, lng) => updateMutation.mutate({ id, data: { lat, lng } })}
      />
      <div className="space-y-3">
        <p className="text-sm text-slate-600">
          Add up to 10 waypoints. At least one waypoint is required to continue.
        </p>
        <WaypointPanel
          waypoints={waypoints}
          onUpdate={(id, update) => updateMutation.mutate({ id, data: update })}
          onDelete={(id) => deleteMutation.mutate(id)}
        />
        <Button
          disabled={waypoints.length < 1}
          onClick={() => {
            router.push("/onboarding/preferences");
          }}
        >
          Save & Continue
        </Button>
      </div>
    </div>
  );
}
