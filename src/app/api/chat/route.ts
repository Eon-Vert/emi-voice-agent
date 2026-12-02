import { NextResponse } from "next/server";
import { findBorrower } from "@/lib/borrowers";
import { tryCallPolicy, trySaveTurn } from "@/lib/db";
import { quotaResponse, takeQuota } from "@/lib/quota";
import { agentReply, errorResponse, isValidHistory, overTurnLimit, TURN_LIMIT_ERROR } from "@/lib/turn";

// Stateless: the browser sends the whole conversation each turn; the server re-checks identity every time.
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const borrower = findBorrower(String(body?.borrowerId ?? ""));
  const history: unknown = body?.history;
  if (Array.isArray(history) && overTurnLimit(history.length + 1)) return NextResponse.json(TURN_LIMIT_ERROR, { status: 429 });
  if (!borrower || !isValidHistory(history)) {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }
  try {
    if (history.length === 0 && !(await takeQuota("conversation"))) return quotaResponse("conversation");
    if (!(await takeQuota("llm"))) return quotaResponse("llm");
    const policy = history.length === 0 ? await tryCallPolicy(borrower.id) : undefined; // demo mode: shown, never blocks
    const result = await agentReply(borrower, history);
    const last = history.at(-1);
    const conversationId = await trySaveTurn(body.conversationId, borrower.id, "text", last?.role === "user" ? last.text : null, result.reply);
    return NextResponse.json({ ...result, conversationId, policy });
  } catch (e) {
    const { body: err, status } = errorResponse(e);
    return NextResponse.json(err, { status });
  }
}
