import { NextResponse } from "next/server";
import { findBorrower } from "@/lib/borrowers";
import { trySaveTurn } from "@/lib/db";
import { getSTT } from "@/lib/stt";
import { agentReply, errorResponse, isValidHistory, MAX_MESSAGES } from "@/lib/turn";

const MAX_BYTES = 2_000_000; // ~1 min of compressed audio; under Vercel's 4.5 MB body limit

// One voice turn: audio → STT → agent → { transcript, reply, timings }.
// Form fields: audio (file), borrowerId, history (JSON array of earlier messages).
export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const audio = form?.get("audio");
  const borrower = findBorrower(String(form?.get("borrowerId") ?? ""));
  let history: unknown = null;
  try {
    history = JSON.parse(String(form?.get("history") ?? "[]"));
  } catch {}
  const audioOk = audio instanceof Blob && audio.size > 0 && audio.size <= MAX_BYTES;
  // Leave room for the new user + assistant messages.
  if (!audioOk || !borrower || !isValidHistory(history) || history.length > MAX_MESSAGES - 2) {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }

  try {
    const t0 = Date.now();
    // Hindi and Urdu sound the same, so auto-detect sometimes writes Urdu script; pin Hindi for Hindi/Hinglish borrowers.
    // shortcut: language fixed per borrower, so an "English" borrower switching to Hindi gets a poor transcript — upgrade to per-turn detection or Sarvam.
    const transcript = await getSTT().transcribe(audio, borrower.language === "English" ? "en" : "hi");
    const t1 = Date.now();
    // Silence or noise: don't spend an LLM call, ask the browser to listen again.
    if (!transcript) return NextResponse.json({ transcript: "", reply: "", timings: { sttMs: t1 - t0, llmMs: 0 } });
    const heard = transcript.slice(0, 1000);
    const result = await agentReply(borrower, [...history, { role: "user", text: heard }]);
    const llmMs = Date.now() - t1;
    const conversationId = await trySaveTurn(form?.get("conversationId"), borrower.id, "voice", heard, result.reply);
    return NextResponse.json({ transcript: heard, ...result, conversationId, timings: { sttMs: t1 - t0, llmMs } });
  } catch (e) {
    const { body: err, status } = errorResponse(e);
    return NextResponse.json(err, { status });
  }
}
