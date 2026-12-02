import { geminiLLM } from "./gemini";
import type { LLM } from "./types";

export type { ChatMessage, LLM } from "./types";

// Pick the vendor by env var. Adding Groq later = one new file + one line here.
export function getLLM(): LLM {
  const provider = process.env.LLM_PROVIDER ?? "gemini";
  switch (provider) {
    case "gemini":
      return geminiLLM();
    default:
      throw new Error(`Unknown LLM_PROVIDER: ${provider}`);
  }
}
