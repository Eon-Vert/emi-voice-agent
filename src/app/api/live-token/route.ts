import { NextResponse } from "next/server";
import { findBorrower } from "@/lib/db";
import { verificationState } from "@/lib/agent";
import { isAbusive } from "@/lib/conduct";
import { LIVE_MODEL, livePrompt, mintLiveToken } from "@/lib/live";
import { quotaResponse, takeQuota, takeVisitorQuota, VISITOR_LIMIT_ERROR } from "@/lib/quota";
import { historyIsGenuine, signHistory, TAMPERED_ERROR } from "@/lib/sign";
import { errorResponse, isValidHistory } from "@/lib/turn";

// Hybrid mode: hand the rest of the call to Gemini Live, but only once CODE has verified identity on the signed history.
// Returns a one-use token with the prompt locked in, plus a grant the browser shows when it saves the live turns.
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const borrower = await findBorrower(String(body?.borrowerId ?? "")).catch(() => undefined);
  const history: unknown = body?.history;
  const conversationId = String(body?.conversationId ?? "");
  if (!borrower || !isValidHistory(history) || !/^[0-9a-f-]{36}$/i.test(conversationId)) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  if (history.at(-1)?.role !== "assistant" || !historyIsGenuine(history, body.sig)) return NextResponse.json(TAMPERED_ERROR, { status: 400 });
  const state = verificationState(history, borrower.phoneLast4);
  const abuses = history.filter((m) => m.role === "user" && isAbusive(m.text)).length;
  if (!state.verified || state.locked || abuses >= 2) return NextResponse.json({ error: "Speech-to-speech starts only after identity is verified." }, { status: 403 });
  try {
    if (!(await takeVisitorQuota(request, "llm"))) return NextResponse.json(VISITOR_LIMIT_ERROR, { status: 429 });
    if (!(await takeQuota("llm"))) return quotaResponse("llm");
    const token = await mintLiveToken(livePrompt(borrower, history));
    return NextResponse.json({ token, model: LIVE_MODEL, grant: signHistory([{ role: "user", text: `live-grant:${conversationId}` }]) });
  } catch (e) {
    const { body: err, status } = errorResponse(e);
    return NextResponse.json(err, { status });
  }
}
