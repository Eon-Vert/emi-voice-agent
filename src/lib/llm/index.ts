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
export function getLLM(): LLM {
  const primary = process.env.LLM_PROVIDER ?? "gemini";
  const backup = process.env.LLM_FALLBACK ?? "groq";
  return backup === "none" || backup === primary ? byName(primary) : withFallback([byName(primary), byName(backup)]);
}
