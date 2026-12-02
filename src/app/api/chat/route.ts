import { NextResponse } from "next/server";
import { findBorrower } from "@/lib/borrowers";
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
    return NextResponse.json(await agentReply(borrower, history));
  } catch (e) {
    const { body: err, status } = errorResponse(e);
    return NextResponse.json(err, { status });
  }
}
