import { getClaudeClient } from "@/lib/claude";
import { buildPreferencePromptSection } from "@/lib/security/prompt-injection";

export interface ProcessPreferencesInput {
  rawPreferenceText: string;
  preferenceTags: string[];
}

export interface ProcessedFactor {
  category: string;
  importance: "critical" | "high" | "medium" | "low";
  notes: string;
}

const IMPORTANCE_LEVELS = ["critical", "high", "medium", "low"] as const;

const SYSTEM_PROMPT = [
  "You are a preference extraction assistant for a real estate app.",
  "Extract lifestyle and location factors from a user's preference text and preference tags.",
  "Return ONLY a JSON array of objects with this exact shape:",
  '[{"category":"string","importance":"critical|high|medium|low","notes":"string"}]',
  "No markdown, no code fences, no explanations, no additional keys.",
  "Use lowercase snake_case for category names.",
  "Prefer these standard categories when applicable: schools, transit, parks, grocery, medical, restaurants, nightlife, cycling, gym_fitness, quiet_neighbourhood, walkability, highway_access, childcare, pet_friendly, cultural_venues.",
  "You may use custom categories when needed.",
  "Include specific detail from the user in notes.",
  "Limit output to at most 15 factors by merging related items and prioritizing the most important.",
].join("\n");

function stripCodeFences(text: string): string {
  return text.replace(/^```(?:json)?\s*|\s*```$/gim, "").trim();
}

function parseProcessedFactors(rawContent: string): ProcessedFactor[] {
  const parsed = JSON.parse(stripCodeFences(rawContent));
  if (!Array.isArray(parsed)) {
    throw new Error("Claude response is not a JSON array");
  }

  const validated = parsed.map((item, index) => {
    if (!item || typeof item !== "object") {
      throw new Error(`Factor at index ${index} is not an object`);
    }

    const category = (item as Record<string, unknown>).category;
    const importance = (item as Record<string, unknown>).importance;
    const notes = (item as Record<string, unknown>).notes;

    if (typeof category !== "string" || typeof notes !== "string") {
      throw new Error(`Factor at index ${index} has invalid string fields`);
    }

    if (!IMPORTANCE_LEVELS.includes(importance as (typeof IMPORTANCE_LEVELS)[number])) {
      throw new Error(`Factor at index ${index} has invalid importance`);
    }

    return { category, importance: importance as ProcessedFactor["importance"], notes };
  });

  return validated.slice(0, 15);
}

async function callClaudeForPreferences(input: ProcessPreferencesInput): Promise<string> {
  const client = getClaudeClient();
  const response = await client.messages.create({
    model: "claude-sonnet-4-20250514",
    max_tokens: 1024,
    temperature: 0,
    system: SYSTEM_PROMPT,
    messages: [
      {
        role: "user",
        content: [
          buildPreferencePromptSection(input.rawPreferenceText),
          `PREFERENCE_TAGS_JSON:\n${JSON.stringify(input.preferenceTags)}`,
          "Extract factors now.",
        ].join("\n\n"),
      },
    ],
  });

  const textBlock = response.content.find((block) => block.type === "text");
  if (!textBlock) {
    throw new Error("Claude response does not contain text content");
  }

  return textBlock.text;
}

export async function processPreferences(
  input: ProcessPreferencesInput,
): Promise<ProcessedFactor[]> {
  const firstPassContent = await callClaudeForPreferences(input);
  try {
    return parseProcessedFactors(firstPassContent);
  } catch (firstError) {
    const secondPassContent = await callClaudeForPreferences(input);
    try {
      return parseProcessedFactors(secondPassContent);
    } catch {
      throw new Error(
        `Claude returned invalid JSON for processed factors after retry: ${
          firstError instanceof Error ? firstError.message : "unknown parse error"
        }`,
      );
    }
  }
}
