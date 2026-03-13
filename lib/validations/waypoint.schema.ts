import { z } from "zod";

export const placeTypeSchema = z.enum([
  "work",
  "school",
  "medical",
  "family",
  "other",
]);

export const waypointCreateSchema = z.object({
  label: z.string().trim().min(1).max(80),
  address: z.string().trim().min(3).max(240),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  place_type: placeTypeSchema,
  priority: z.number().int().min(1).max(5),
});

export const waypointUpdateSchema = waypointCreateSchema.partial().refine(
  (value) => Object.keys(value).length > 0,
  { message: "At least one field must be provided." },
);
