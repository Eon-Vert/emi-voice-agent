import { createHmac, timingSafeEqual } from "node:crypto";
import type { ChatMessage } from "@/lib/llm/types";

// The browser keeps the conversation and sends it back every turn, so it could forge an agent line
// ("Agent: your loan is waived") to steer the AI. Each reply comes with a signature of the history so far;
// the next request must carry it back, so only lines the server really said are accepted.
function sign(history: ChatMessage[]) {
  const key = "history:" + (process.env.SITE_PASSWORD ?? "");
  return createHmac("sha256", key).update(JSON.stringify(history.map((m) => [m.role, m.text]))).digest("hex");
}

export function signHistory(history: ChatMessage[]) {
  return sign(history);
}

// Trailing caller messages are new (or a retry after an error); everything before them must match the signature.
export function historyIsGenuine(history: ChatMessage[], signature: unknown) {
  let end = history.length;
  while (end > 0 && history[end - 1].role === "user") end--;
  if (end === 0) return true; // nothing the server said yet
  if (typeof signature !== "string" || signature.length !== 64) return false;
  return timingSafeEqual(Buffer.from(sign(history.slice(0, end))), Buffer.from(signature));
}

export const TAMPERED_ERROR = { error: "This call's history doesn't match what the agent said. Start a new call." };
