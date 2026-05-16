import { z } from "zod";
import { normalizePreferenceText } from "@/lib/security/prompt-injection";

export const preferencesSchema = z.object({
  raw_preference_text: z
    .string()
    .max(1000)
    .transform((value) => normalizePreferenceText(value)),
  preference_tags: z.array(z.string().trim().min(1).max(64)).max(25),
});
