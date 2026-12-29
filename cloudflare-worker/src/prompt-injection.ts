/** Same rules as the web app's lib/security/prompt-injection.ts. The packages don't share imports, so keep both in step. */
const INJECTION_PATTERNS = [
  /\b(ignore|disregard|forget)\b.{0,40}\b(previous|prior|above|earlier)\b.{0,30}\b(instruction|prompt|message)s?\b/i,
  /(^|\n)\s*(system|assistant|developer|user)\s*:\s*/i,
  /\b(system prompt|developer prompt|hidden prompt|secret prompt|internal instructions?)\b/i,
  /\b(reveal|show|print|expose|leak|dump)\b.{0,30}\b(prompt|instruction|chain[- ]?of[- ]?thought|policy)\b/i,
  /\b(jailbreak|do anything now|dan\b|bypass safety|override safety)\b/i,
  /(```|<\s*\/?\s*(system|assistant|listing_description)\s*>)/i,
];

/** Checks every string anywhere inside the value. */
export function looksLikePromptInjection(value: unknown): boolean {
  if (typeof value === "string") return INJECTION_PATTERNS.some((pattern) => pattern.test(value));
  if (value && typeof value === "object") return Object.values(value).some(looksLikePromptInjection);
  return false;
}
