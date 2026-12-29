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
const DIRECTIONS = ["near", "avoid"] as const;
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
  'direction is "near" when the user wants the place close by, and "avoid" when they want to live away from it.',
  "For avoid factors, importance is how strongly the user wants to stay away.",
  "If the user says they do not need or do not care about something, that is indifference, not avoidance: leave it out.",
  "Never output the same category twice.",
  "Include specific detail from the user in notes.",
  "Limit output to at most 15 factors by merging related items and prioritizing the most important.",
].join("\n");

/** The API holds Claude to this shape, so it can't add a second list or commentary after its answer. */
const OUTPUT_SCHEMA = {
  type: "object",
  properties: {
    factors: {
      type: "array",
      items: {
        type: "object",
        properties: {
          category: { type: "string", enum: [...FACTOR_CATEGORIES] },
          direction: { type: "string", enum: [...DIRECTIONS] },
          importance: { type: "string", enum: [...IMPORTANCE_LEVELS] },
          notes: { type: "string" },
        },
        required: ["category", "direction", "importance", "notes"],
        additionalProperties: false,
      },
    },
  },
  required: ["factors"],
  additionalProperties: false,
};

/** This model may change the capitalization of listed values. */
const lower = (value: unknown) => (typeof value === "string" ? value.toLowerCase() : value);

function parseClaudeFactors(rawContent: string): ClaudeProcessedFactor[] {
  const parsed = (JSON.parse(rawContent) as { factors?: unknown } | null)?.factors;
  if (!Array.isArray(parsed)) {
    throw new Error("Claude response has no factors list");
  }

  const validated = parsed.map((item, index): ClaudeProcessedFactor | null => {
    if (!item || typeof item !== "object") {
      throw new Error(`Factor at index ${index} is not an object`);
    }

    const category = lower((item as Record<string, unknown>).category);
    const importance = lower((item as Record<string, unknown>).importance);
    const direction = lower((item as Record<string, unknown>).direction);
    const notes = (item as Record<string, unknown>).notes;

    if (typeof category !== "string" || typeof notes !== "string") {
      throw new Error(`Factor at index ${index} has invalid string fields`);
    }

    if (!IMPORTANCE_LEVELS.includes(importance as (typeof IMPORTANCE_LEVELS)[number])) {
      throw new Error(`Factor at index ${index} has invalid importance`);
    }

    if (!DIRECTIONS.includes(direction as (typeof DIRECTIONS)[number])) {
      throw new Error(`Factor at index ${index} has invalid direction`);
    }

    if (!CATEGORY_SET.has(category as FactorCategory)) {
      console.warn(`[preferences] dropped unknown category "${category}"`);
      return null;
    }

    return {
      category: category as FactorCategory,
      importance: importance as ClaudeProcessedFactor["importance"],
      direction: direction as ClaudeProcessedFactor["direction"],
      notes,
    };
  });

  const byCategory = new Map<FactorCategory, ClaudeProcessedFactor>();
  for (const factor of validated) {
    if (!factor) continue;
    const earlier = byCategory.get(factor.category);
    if (earlier && earlier.direction !== factor.direction) {
      throw new Error(`"${factor.category}" is both wanted and avoided`);
    }
    if (!earlier) byCategory.set(factor.category, factor);
  }
  if (byCategory.size > 15) console.warn(`[preferences] kept 15 of ${byCategory.size} factors`);
  return [...byCategory.values()].slice(0, 15);
}

function enrichFactors(claudeFactors: ClaudeProcessedFactor[]): ProcessedFactor[] {
  return claudeFactors.map((factor) => {
    const config = CATEGORY_CONFIG[factor.category];
    return {
      category: factor.category,
      importance: factor.importance,
      direction: factor.direction,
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
    max_tokens: 2048,
    temperature: 0,
    system: SYSTEM_PROMPT,
    output_config: { format: { type: "json_schema", schema: OUTPUT_SCHEMA } },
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

  if (response.stop_reason !== "end_turn") {
    throw new Error(`Claude stopped early (${response.stop_reason})`);
  }

  const textBlock = response.content.find((block) => block.type === "text");
  if (!textBlock) {
    throw new Error("Claude response does not contain text content");
  }

  return textBlock.text;
}

export async function processPreferences(
  input: ProcessPreferencesInput,
): Promise<ProcessedFactor[]> {
  // No second attempt: the same request at temperature 0 gets the same answer. The SDK already retries network and server errors.
  return enrichFactors(parseClaudeFactors(await callClaudeForPreferences(input)));
}
