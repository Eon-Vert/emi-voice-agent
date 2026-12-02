import { after, NextResponse } from "next/server";
import { findBorrower } from "@/lib/borrowers";
import { conversationIdFor, tryCallPolicy, trySaveTurn } from "@/lib/db";
import { quotaResponse, takeQuota, takeVisitorQuota, VISITOR_LIMIT_ERROR } from "@/lib/quota";
import { historyIsGenuine, signHistory, TAMPERED_ERROR } from "@/lib/sign";
import { agentReply, errorResponse, logTurn, isValidHistory, overTurnLimit, TURN_LIMIT_ERROR } from "@/lib/turn";

// Stateless: the browser sends the whole conversation each turn; the server re-checks identity every time.
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const borrower = findBorrower(String(body?.borrowerId ?? ""));
  const history: unknown = body?.history;
  if (Array.isArray(history) && overTurnLimit(history.length + 1)) return NextResponse.json(TURN_LIMIT_ERROR, { status: 429 });
  if (!borrower || !isValidHistory(history)) {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }
  if (!historyIsGenuine(history, body.sig)) return NextResponse.json(TAMPERED_ERROR, { status: 400 });
  try {
    if (history.length === 0 && !(await takeQuota("conversation"))) return quotaResponse("conversation");
    if (!(await takeVisitorQuota(request, "llm"))) return NextResponse.json(VISITOR_LIMIT_ERROR, { status: 429 });
    if (!(await takeQuota("llm"))) return quotaResponse("llm");
    const policy = history.length === 0 ? await tryCallPolicy(borrower.id) : undefined; // demo mode: shown, never blocks
    const result = await agentReply(borrower, history);
    const last = history.at(-1);
    const conversationId = conversationIdFor(body.conversationId, history.length === 0);
    // Save and log after the reply is sent: the caller never waits for the database.
    after(() => trySaveTurn(conversationId, borrower.id, "text", last?.role === "user" ? last.text : null, result.reply, result));
    logTurn({ conversationId, mode: "text", borrowerId: borrower.id, decision: result.decision, model: result.model, llmMs: result.llmMs });
    return NextResponse.json({ ...result, conversationId, policy, sig: signHistory([...history, { role: "assistant", text: result.reply }]) });
  } catch (e) {
    const { body: err, status } = errorResponse(e);
    return NextResponse.json(err, { status });
  }
}
