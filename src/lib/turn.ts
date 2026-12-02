import { abuseEnd, abuseWarning, buildSystemPrompt, manipulationRefusal, safeReply, identityQuestion, leaksLoanInfo, currentLanguage, lockedReply, openingLine, verificationState, wrongDigitsReply } from "@/lib/agent";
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
export async function agentReply(profile: Borrower, messages: ChatMessage[]) {
  // Every reply (fixed or AI) uses the language the caller is speaking now, not just the profile's (step 6).
  const borrower = { ...profile, language: currentLanguage(messages, profile.language) };
  const state = verificationState(messages, borrower.phoneLast4);
  if (state.locked) return { reply: lockedReply(borrower), ...state };
  if (state.lastFailed) return { reply: wrongDigitsReply(borrower), ...state };
  if (!messages.length) return { reply: openingLine(borrower), ...state };
  // Abusive caller: first time a warning, after that end the call (fixed text, no AI call).
  const userTexts = messages.filter((m) => m.role === "user").map((m) => m.text);
  const abuses = userTexts.filter(isAbusive).length;
  if (abuses >= 2) return { reply: abuseEnd(borrower), ...state, ended: true };
  const last = userTexts.at(-1) ?? "";
  if (isAbusive(last)) return { reply: abuseWarning(borrower), ...state };
  // Before verification the refusal would hint at dues, so ask for the digits instead.
  if (isManipulation(last)) return { reply: state.verified ? manipulationRefusal(borrower) : identityQuestion(borrower), ...state };
  // Gemini needs a user turn first; this fake one makes the agent open the call.
  const withOpening: ChatMessage[] = [{ role: "user", text: "[Call connected. Greet the customer.]" }, ...messages];
  const reply = await getLLM().reply(buildSystemPrompt(borrower, state), withOpening);
  if (!state.verified && leaksLoanInfo(reply)) return { reply: identityQuestion(borrower), ...state };
  if (breaksConduct(reply)) return { reply: safeReply(borrower), ...state }; // never send a threat, waiver or upsell
  return { reply, ...state };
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
