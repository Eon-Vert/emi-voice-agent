import { NextResponse } from "next/server";
import { buildSystemPrompt, LOCKED_REPLY, verificationState } from "@/lib/agent";
import { findBorrower } from "@/lib/borrowers";
import { getLLM, type ChatMessage } from "@/lib/llm";

const MAX_MESSAGES = 40;
const MAX_CHARS = 1000;

// Stateless: the browser sends the whole conversation each turn; the server re-checks identity every time.
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const borrower = findBorrower(String(body?.borrowerId ?? ""));
  const history: unknown = body?.history;

  // Validate everything from the browser (trust boundary).
  const valid =
    Array.isArray(history) &&
    history.length <= MAX_MESSAGES &&
    history.every(
      (m) => (m?.role === "user" || m?.role === "assistant") && typeof m.text === "string" && m.text.length <= MAX_CHARS,
    );
  if (!borrower || !valid) {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }

  const messages = history as ChatMessage[];
  const state = verificationState(messages, borrower.phoneLast4);
  if (state.locked) return NextResponse.json({ reply: LOCKED_REPLY, ...state });
  // Gemini needs a user turn first; this fake one makes the agent open the call.
  const withOpening: ChatMessage[] = [{ role: "user", text: "[Call connected. Greet the customer.]" }, ...messages];

  try {
    const reply = await getLLM().reply(buildSystemPrompt(borrower, state), withOpening);
    return NextResponse.json({ reply, ...state });
  } catch (e) {
    console.error(e);
    const rateLimited = String(e).includes(" 429");
    return NextResponse.json(
      { error: rateLimited ? "AI is busy (free-tier limit). Wait a minute and retry." : "AI call failed. Try again." },
      { status: rateLimited ? 429 : 502 },
    );
  }
}
