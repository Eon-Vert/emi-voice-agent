import { NextResponse } from "next/server";
import { findBorrower } from "@/lib/borrowers";
import { trySaveTurn } from "@/lib/db";
import { agentReply, errorResponse, isValidHistory } from "@/lib/turn";

// Stateless: the browser sends the whole conversation each turn; the server re-checks identity every time.
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const borrower = findBorrower(String(body?.borrowerId ?? ""));
  const history: unknown = body?.history;
  if (!borrower || !isValidHistory(history)) {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }
  try {
    const result = await agentReply(borrower, history);
    const last = history.at(-1);
    const conversationId = await trySaveTurn(body.conversationId, borrower.id, "text", last?.role === "user" ? last.text : null, result.reply);
    return NextResponse.json({ ...result, conversationId });
  } catch (e) {
    const { body: err, status } = errorResponse(e);
    return NextResponse.json(err, { status });
  }
}
