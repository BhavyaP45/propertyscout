import { z } from "zod";

export const preferencesSchema = z.object({
  raw_preference_text: z.string().trim().min(50).max(1000),
});
