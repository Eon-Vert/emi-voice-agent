import type { ChatMessage, LLM } from "./types";

// A blip (timeout, network, 5xx) gets one quick retry on the same vendor; anything else (429 limit, bad key) goes straight to the next.
// `name` ends up as the vendor that actually answered, so observability records which model replied.
// A vendor that answered 429 (limit reached) is skipped for a minute, so later turns don't pay a wasted request first.
// shortcut: per server instance memory, not shared; upgrade to the DB if many instances run at once.
const limitedUntil = new Map<string, number>();
const LIMIT_COOLDOWN_MS = 60_000;

export function withFallback(llms: LLM[], retryDelayMs = 300): LLM {
  const wrapper: LLM = {
    name: llms[0].name,
    async reply(systemPrompt: string, history: ChatMessage[]) {
      let lastError: unknown;
      const ready = llms.filter((l) => (limitedUntil.get(l.name) ?? 0) <= Date.now());
      for (const llm of ready.length ? ready : llms) {
        for (let attempt = 1; attempt <= 2; attempt++) {
          try {
            const text = await llm.reply(systemPrompt, history);
            wrapper.name = llm.name;
            return text;
          } catch (e) {
            lastError = e;
            if (/ 429\b/.test(String(e))) limitedUntil.set(llm.name, Date.now() + LIMIT_COOLDOWN_MS);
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
