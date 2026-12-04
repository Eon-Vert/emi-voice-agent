import { geminiLLM } from "./gemini";
import { groqLLM } from "./groq";
import { withFallback } from "./fallback";
import type { LLM } from "./types";

export type { ChatMessage, LLM } from "./types";

function byName(provider: string): LLM {
  switch (provider) {
    case "gemini":
      return geminiLLM();
    case "groq":
      return groqLLM();
    default:
      throw new Error(`Unknown LLM provider: ${provider}`);
  }
}

// Primary from LLM_PROVIDER, backup from LLM_FALLBACK ("none" turns the backup off).
// Groq first: measured 4 Dec, P50 0.68 s / P90 0.96 s vs Gemini free tier 1.2 s / 5.9 s (queueing + 15/min limit). On a Groq 429 the call moves to Gemini.
export function getLLM(): LLM {
  const primary = process.env.LLM_PROVIDER ?? "groq";
  const backup = process.env.LLM_FALLBACK ?? "gemini";
  return backup === "none" || backup === primary ? byName(primary) : withFallback([byName(primary), byName(backup)]);
}
