"use client";

import { LocalWaypoint, PLACE_TYPE_OPTIONS } from "@/components/map/types";
import { Button } from "@/components/ui/button";

type Props = {
  waypoints: LocalWaypoint[];
  onUpdate: (id: string, update: Partial<LocalWaypoint>) => void;
  onDelete: (id: string) => void;
};

export function WaypointPanel({ waypoints, onUpdate, onDelete }: Props) {
  return (
    <div className="space-y-3">
      {waypoints.map((waypoint) => (
        <div key={waypoint.id} className="rounded-lg border border-[#E8E6EF] bg-white p-3">
          <div className="space-y-2">
            <input
              value={waypoint.label}
              onChange={(event) => onUpdate(waypoint.id, { label: event.target.value })}
              className="w-full rounded border border-[#E8E6EF] px-2 py-1 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-grape-pale"
              placeholder="Label"
            />
            <p className="text-xs text-mist">{waypoint.address}</p>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={waypoint.place_type}
                onChange={(event) =>
                  onUpdate(waypoint.id, { place_type: event.target.value as LocalWaypoint["place_type"] })
                }
                className="rounded border border-[#E8E6EF] px-2 py-1 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-grape-pale"
              >
                {PLACE_TYPE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <div className="flex items-center gap-2">
                <input
                  type="range"
                  min={1}
                  max={5}
                  value={waypoint.priority}
                  className="w-full"
                  onChange={(event) =>
                    onUpdate(waypoint.id, {
                      priority: Number(event.target.value),
                    })
                  }
                />
                <span className="text-xs text-ps-slate">{waypoint.priority}</span>
              </div>
            </div>
            <Button variant="ghost" className="text-rose-600" onClick={() => onDelete(waypoint.id)}>
              Delete
            </Button>
          </div>
        </div>
      ))}
    </div>
  );
}
