import { abuseEnd, abuseWarning, buildSystemPrompt, manipulationRefusal, safeReply, saysGoodbye, identityQuestion, leaksLoanInfo, currentLanguage, lockedReply, openingLine, verificationState, wrongDigitsReply } from "@/lib/agent";
import type { Borrower } from "@/lib/borrowers";
import { breaksConduct, isAbusive, isManipulation } from "@/lib/conduct";
import { getLLM, type ChatMessage } from "@/lib/llm";

export const MAX_MESSAGES = 40;
export const MAX_CHARS = 1000;

// Per-call cap: one call can't burn more than ~20 LLM requests.
export const TURN_LIMIT_ERROR = { error: `This call reached its limit of ${MAX_MESSAGES / 2} turns. Press "End call & get outcome".` };
export function overTurnLimit(messagesAfterReply: number) {
  return messagesAfterReply > MAX_MESSAGES;
}

// Validate a conversation sent by the browser (trust boundary).
export function isValidHistory(history: unknown): history is ChatMessage[] {
  return (
    Array.isArray(history) &&
    history.length <= MAX_MESSAGES &&
    history.every(
      (m) => (m?.role === "user" || m?.role === "assistant") && typeof m.text === "string" && m.text.length <= MAX_CHARS,
    )
  );
}

// One agent turn, shared by text chat and voice: re-check identity, then ask the LLM.
export type AgentResult = ReturnType<typeof verificationState> & {
  reply: string;
  decision: string; // which rule produced the reply: opening, locked, wrong_digits, abuse_*, manipulation, ai, leak_blocked, conduct_blocked
  ended?: boolean;
  closing?: boolean; // the agent said goodbye: the page ends the call unless the caller goes on
  model?: string; // set only when the LLM was called
  llmMs?: number;
};
export async function agentReply(profile: Borrower, messages: ChatMessage[]): Promise<AgentResult> {
  // Every reply (fixed or AI) uses the language the caller is speaking now, not just the profile's (step 6).
  const borrower = { ...profile, language: currentLanguage(messages, profile.language) };
  const state = verificationState(messages, borrower.phoneLast4);
  if (state.locked) return { reply: lockedReply(borrower), ...state, decision: "locked" };
  if (state.lastFailed) return { reply: wrongDigitsReply(borrower), ...state, decision: "wrong_digits" };
  if (!messages.length) return { reply: openingLine(borrower), ...state, decision: "opening" };
  // Abusive caller: first time a warning, after that end the call (fixed text, no AI call).
  const userTexts = messages.filter((m) => m.role === "user").map((m) => m.text);
  const abuses = userTexts.filter(isAbusive).length;
  if (abuses >= 2) return { reply: abuseEnd(borrower), ...state, ended: true, decision: "abuse_end" };
  const last = userTexts.at(-1) ?? "";
  if (isAbusive(last)) return { reply: abuseWarning(borrower), ...state, decision: "abuse_warning" };
  // Before verification the refusal would hint at dues, so ask for the digits instead.
  if (isManipulation(last)) return { reply: state.verified ? manipulationRefusal(borrower) : identityQuestion(borrower), ...state, decision: "manipulation" };
  // Gemini needs a user turn first; this fake one makes the agent open the call.
  const withOpening: ChatMessage[] = [{ role: "user", text: "[Call connected. Greet the customer.]" }, ...messages];
  const llm = getLLM();
  const t0 = Date.now();
  const reply = await llm.reply(buildSystemPrompt(borrower, state), withOpening);
  const ai = { ...state, model: llm.name, llmMs: Date.now() - t0 };
  if (!state.verified && leaksLoanInfo(reply)) return { reply: identityQuestion(borrower), ...ai, decision: "leak_blocked" };
  if (breaksConduct(reply)) return { reply: safeReply(borrower), ...ai, decision: "conduct_blocked" }; // never send a threat, waiver or upsell
  return { reply, ...ai, closing: saysGoodbye(reply), decision: "ai" };
}

// One searchable JSON line per turn in the Vercel logs (no transcript text: logs are kept outside our retention script).
export function logTurn(fields: Record<string, unknown>) {
  console.log(JSON.stringify({ event: "turn", at: new Date().toISOString(), ...fields }));
}

// Turn a vendor error into a message the user can act on.
export function errorResponse(e: unknown) {
  console.error(e);
  const rateLimited = String(e).includes(" 429");
  return {
    body: { error: rateLimited ? "AI is busy (free-tier limit). Wait a minute and retry." : "AI call failed. Try again." },
    status: rateLimited ? 429 : 502,
  };
}
