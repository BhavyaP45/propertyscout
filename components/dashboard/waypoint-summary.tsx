"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { WaypointPanel } from "@/components/map/waypoint-panel";
import { Waypoint } from "@/components/map/types";
import { apiClient } from "@/lib/api/client";

const waypointsKey = ["dashboard-waypoints"];

export function WaypointSummary({ initialWaypoints }: { initialWaypoints: Waypoint[] }) {
  const queryClient = useQueryClient();
  const { data: waypoints = [] } = useQuery({
    queryKey: waypointsKey,
    queryFn: () => apiClient.listWaypoints() as Promise<Waypoint[]>,
    initialData: initialWaypoints,
    staleTime: 30_000,
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<Waypoint> }) =>
      apiClient.updateWaypoint(id, data),
    onMutate: async ({ id, data }) => {
      const previous = queryClient.getQueryData<Waypoint[]>(waypointsKey) ?? [];
      queryClient.setQueryData<Waypoint[]>(
        waypointsKey,
        previous.map((waypoint) => (waypoint.id === id ? { ...waypoint, ...data } : waypoint)),
      );
      return { previous };
    },
    onError: (_error, _variables, context) => {
      if (context?.previous) queryClient.setQueryData(waypointsKey, context.previous);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: apiClient.deleteWaypoint,
    onMutate: async (id) => {
      const previous = queryClient.getQueryData<Waypoint[]>(waypointsKey) ?? [];
      queryClient.setQueryData<Waypoint[]>(
        waypointsKey,
        previous.filter((waypoint) => waypoint.id !== id),
      );
      return { previous };
    },
    onError: (_error, _id, context) => {
      if (context?.previous) queryClient.setQueryData(waypointsKey, context.previous);
    },
  });

  return (
    <WaypointPanel
      waypoints={waypoints}
      onUpdate={(id, update) => updateMutation.mutate({ id, data: update })}
      onDelete={(id) => deleteMutation.mutate(id)}
    />
  );
}
