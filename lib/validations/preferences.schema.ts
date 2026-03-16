import { z } from "zod";

export const preferencesSchema = z.object({
  raw_preference_text: z.string().trim().max(1000),
  preference_tags: z.array(z.string().trim().min(1).max(64)).max(25),
});
