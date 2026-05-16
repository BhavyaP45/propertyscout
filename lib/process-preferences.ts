import { getClaudeClient } from "@/lib/claude";
import { buildPreferencePromptSection } from "@/lib/security/prompt-injection";
import { CATEGORY_CONFIG } from "@/lib/osm-tag-map";
import {
  FACTOR_CATEGORIES,
  type ClaudeProcessedFactor,
  type FactorCategory,
  type ProcessedFactor,
} from "@/lib/types/processed-factors";

export interface ProcessPreferencesInput {
  rawPreferenceText: string;
  preferenceTags: string[];
}

const IMPORTANCE_LEVELS = ["critical", "high", "medium", "low"] as const;
const CATEGORY_SET = new Set<FactorCategory>(FACTOR_CATEGORIES);
const CATEGORY_OPTIONS_PROMPT = FACTOR_CATEGORIES.map((category) => {
  const config = CATEGORY_CONFIG[category];
  return `${category}: "${config.label}"`;
}).join(", ");

const SYSTEM_PROMPT = [
  "You are a preference extraction assistant for a real estate app.",
  "Extract lifestyle and location factors from a user's preference text and preference tags using only the provided category list.",
  `Valid categories: [${CATEGORY_OPTIONS_PROMPT}]`,
  "For each factor, choose one best category from that list.",
  "If a user need does not fit any listed category, skip it and do not invent new categories.",
  "Return ONLY a JSON array of objects with this exact shape:",
  '[{"category":"string","importance":"critical|high|medium|low","notes":"string"}]',
  "No markdown, no code fences, no explanations, no additional keys.",
  "Include specific detail from the user in notes.",
  "Limit output to at most 15 factors by merging related items and prioritizing the most important.",
].join("\n");

function stripCodeFences(text: string): string {
  return text.replace(/^```(?:json)?\s*|\s*```$/gim, "").trim();
}

function parseClaudeFactors(rawContent: string): ClaudeProcessedFactor[] {
  const parsed = JSON.parse(stripCodeFences(rawContent));
  if (!Array.isArray(parsed)) {
    throw new Error("Claude response is not a JSON array");
  }

  const validated = parsed.map((item, index): ClaudeProcessedFactor | null => {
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

    if (!CATEGORY_SET.has(category as FactorCategory)) {
      return null;
    }

    return {
      category: category as FactorCategory,
      importance: importance as ClaudeProcessedFactor["importance"],
      notes,
    };
  });

  return validated.filter((factor): factor is ClaudeProcessedFactor => factor !== null).slice(0, 15);
}

function enrichFactors(claudeFactors: ClaudeProcessedFactor[]): ProcessedFactor[] {
  return claudeFactors.map((factor) => {
    const config = CATEGORY_CONFIG[factor.category];
    return {
      category: factor.category,
      importance: factor.importance,
      notes: factor.notes,
      osm_tags: config.osm_tags,
      search_radius_m: config.search_radius_m,
    };
  });
}

async function callClaudeForPreferences(input: ProcessPreferencesInput): Promise<string> {
  const client = getClaudeClient();
  const response = await client.messages.create({
    model: "claude-sonnet-4-6",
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
    return enrichFactors(parseClaudeFactors(firstPassContent));
  } catch (firstError) {
    const secondPassContent = await callClaudeForPreferences(input);
    try {
      return enrichFactors(parseClaudeFactors(secondPassContent));
    } catch {
      throw new Error(
        `Claude returned invalid JSON for processed factors after retry: ${
          firstError instanceof Error ? firstError.message : "unknown parse error"
        }`,
      );
    }
  }
}
