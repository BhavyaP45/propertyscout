import { z } from "zod";
import { assessPromptInjection, normalizePreferenceText } from "@/lib/security/prompt-injection";

export const preferencesSchema = z.object({
  raw_preference_text: z
    .string()
    .max(1000)
    .transform((value) => normalizePreferenceText(value))
    .superRefine((value, ctx) => {
      const assessment = assessPromptInjection(value);
      if (assessment.isBlocked) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            "Preference text looks like system instructions. Please describe only your housing and neighborhood preferences.",
        });
      }
    }),
  preference_tags: z.array(z.string().trim().min(1).max(64)).max(25),
});
