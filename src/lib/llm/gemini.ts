import type { ChatMessage, LLM } from "./types";

// Plain REST call (no SDK): one fetch, easy to read, no extra dependency.
export function geminiLLM(): LLM {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY is not set");
  const model = process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite";

  return {
    name: `gemini:${model}`,
    async reply(systemPrompt: string, history: ChatMessage[]) {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            // Gemini calls the assistant "model".
            contents: history.map((m) => ({
              role: m.role === "assistant" ? "model" : "user",
              parts: [{ text: m.text }],
            })),
          }),
          signal: AbortSignal.timeout(10_000), // a hung request fails over instead of freezing the call
        },
      );
      if (!res.ok) {
        // 429 = free-tier rate limit hit (15/min, 500/day).
        throw new Error(`Gemini error ${res.status}: ${(await res.text()).slice(0, 300)}`);
      }
      const data = await res.json();
      const text = data.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("");
      if (!text) throw new Error("Gemini returned no text");
      return text.trim();
    },
  };
}
