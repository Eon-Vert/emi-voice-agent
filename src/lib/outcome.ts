// End-of-call extraction: the prompt and a Zod schema that checks the LLM's JSON.
import { z } from "zod";

export const OUTCOMES = ["promise_to_pay", "later_date", "dispute", "wrong_number", "third_party",
  "hardship_handoff", "human_requested", "no_resolution", "abusive_ended", "no_response"] as const;

// Never trust model JSON blindly: required fields must be valid; vague optional ones ("next week") become null.
const OutcomeSchema = z.object({
  outcome: z.enum(OUTCOMES),
  promised_date: z.iso.date().nullable().catch(null), // YYYY-MM-DD
  promised_amount: z.number().positive().transform(Math.round).nullable().catch(null), // rupees
  callback_at: z.iso.datetime({ offset: true }).nullable().catch(null), // "call me at X"
  sentiment: z.enum(["positive", "neutral", "negative"]),
  summary: z.string().trim().min(1).transform((t) => t.slice(0, 500)),
});
export type Outcome = z.infer<typeof OutcomeSchema>;

// These need a person to follow up (PLAN.md requirement 4).
export const HANDOFF_OUTCOMES: Outcome["outcome"][] = ["dispute", "hardship_handoff", "human_requested"];

export function extractionPrompt(today: string) {
  return `You analyse a finished EMI collections call between an AI agent and a customer. Today is ${today}.
Reply with ONLY a JSON object, no other text:
{"outcome": one of ${OUTCOMES.join(" | ")},
 "promised_date": "YYYY-MM-DD" if the customer committed to pay on a date (resolve "Friday" etc. from today), else null,
 "promised_amount": rupees as a number if an amount was agreed, else null,
 "callback_at": "YYYY-MM-DDTHH:MM:00+05:30" if the customer asked to be called back at a specific time, else null,
 "sentiment": "positive" | "neutral" | "negative" (the customer's mood),
 "summary": one sentence describing what happened}
promise_to_pay = will pay by the due date or today; later_date = agreed to pay on a later date; no_response = the customer said nothing useful.`;
}

// Returns null if the LLM's answer isn't valid.
export function parseOutcome(text: string): Outcome | null {
  const json = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1); // tolerate ```json fences
  try {
    return OutcomeSchema.safeParse(JSON.parse(json)).data ?? null;
  } catch {
    return null; // not JSON at all
  }
}
