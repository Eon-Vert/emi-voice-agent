import type { ChatMessage, LLM } from "./types";

// Groq's OpenAI-compatible chat endpoint. The primary LLM (fastest measured); same key as Groq STT.
export function groqLLM(): LLM {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) throw new Error("GROQ_API_KEY is not set");
  const model = process.env.GROQ_LLM_MODEL ?? "openai/gpt-oss-120b";

  return {
    name: `groq:${model}`,
    async reply(systemPrompt: string, history: ChatMessage[]) {
      const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model,
          reasoning_effort: "low", // gpt-oss "thinks" before answering; low keeps a voice turn fast
          messages: [{ role: "system", content: systemPrompt }, ...history.map((m) => ({ role: m.role, content: m.text }))],
        }),
        signal: AbortSignal.timeout(10_000),
      });
      // 429 = free-tier limit hit (30/min, 1,000/day, 8K tokens/min).
      if (!res.ok) throw new Error(`Groq LLM error ${res.status}: ${(await res.text()).slice(0, 300)}`);
      const data = await res.json();
      const text = data.choices?.[0]?.message?.content;
      if (!text) throw new Error("Groq returned no text");
      return text.trim();
    },
  };
}
