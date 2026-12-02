import type { ChatMessage, LLM } from "./types";

// A blip (timeout, network, 5xx) gets one quick retry on the same vendor; anything else (429 limit, bad key) goes straight to the next.
// `name` ends up as the vendor that actually answered, so observability records which model replied.
export function withFallback(llms: LLM[], retryDelayMs = 300): LLM {
  const wrapper: LLM = {
    name: llms[0].name,
    async reply(systemPrompt: string, history: ChatMessage[]) {
      let lastError: unknown;
      for (const llm of llms) {
        for (let attempt = 1; attempt <= 2; attempt++) {
          try {
            const text = await llm.reply(systemPrompt, history);
            wrapper.name = llm.name;
            return text;
          } catch (e) {
            lastError = e;
            console.error(JSON.stringify({ event: "llm_error", llm: llm.name, attempt, error: String(e).slice(0, 200) }));
            if (attempt === 2 || !isBlip(e)) break;
            await new Promise((ok) => setTimeout(ok, retryDelayMs));
          }
        }
      }
      throw lastError; // every vendor failed: the route turns this into a friendly message
    },
  };
  return wrapper;
}

function isBlip(e: unknown) {
  const s = String(e);
  return /error 5\d\d|TimeoutError|aborted|fetch failed|ECONNRESET/i.test(s);
}
