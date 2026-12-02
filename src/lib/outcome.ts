// End-of-call extraction: the prompt and a strict parser for the LLM's JSON (no imports, so tests can load it directly).
export const OUTCOMES = ["promise_to_pay", "later_date", "dispute", "wrong_number", "third_party",
  "hardship_handoff", "human_requested", "no_resolution", "abusive_ended", "no_response"] as const;
export type Outcome = {
  outcome: (typeof OUTCOMES)[number];
  promised_date: string | null; // YYYY-MM-DD
  promised_amount: number | null; // rupees
  sentiment: "positive" | "neutral" | "negative";
  summary: string;
};
// These need a person to follow up (PLAN.md requirement 4).
export const HANDOFF_OUTCOMES: Outcome["outcome"][] = ["dispute", "hardship_handoff", "human_requested"];

export function extractionPrompt(today: string) {
  return `You analyse a finished EMI collections call between an AI agent and a customer. Today is ${today}.
Reply with ONLY a JSON object, no other text:
{"outcome": one of ${OUTCOMES.join(" | ")},
 "promised_date": "YYYY-MM-DD" if the customer committed to pay on a date (resolve "Friday" etc. from today), else null,
 "promised_amount": rupees as a number if an amount was agreed, else null,
 "sentiment": "positive" | "neutral" | "negative" (the customer's mood),
 "summary": one sentence describing what happened}
promise_to_pay = will pay by the due date or today; later_date = agreed to pay on a later date; no_response = the customer said nothing useful.`;
}

// Returns null if the LLM's answer isn't valid; never trust its JSON blindly.
export function parseOutcome(text: string): Outcome | null {
  const json = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1); // tolerate ```json fences
  let o: Record<string, unknown>;
  try {
    o = JSON.parse(json);
  } catch {
    return null;
  }
  const date = typeof o.promised_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(o.promised_date) ? o.promised_date : null;
  const amount = typeof o.promised_amount === "number" && o.promised_amount > 0 ? Math.round(o.promised_amount) : null;
  if (!OUTCOMES.includes(o.outcome as Outcome["outcome"])) return null;
  if (!["positive", "neutral", "negative"].includes(o.sentiment as string)) return null;
  if (typeof o.summary !== "string" || !o.summary.trim()) return null;
  return { outcome: o.outcome as Outcome["outcome"], promised_date: date, promised_amount: amount,
    sentiment: o.sentiment as Outcome["sentiment"], summary: o.summary.trim().slice(0, 500) };
}
