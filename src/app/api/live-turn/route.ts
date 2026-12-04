import { NextResponse } from "next/server";
import { findBorrower, saveTurn, sql } from "@/lib/db";
import { LIVE_MODEL } from "@/lib/live";
import { signHistory } from "@/lib/sign";
import { MAX_CHARS, MAX_MESSAGES } from "@/lib/turn";

// Hybrid mode: the browser saves each Gemini Live exchange (its transcripts), so the outcome at the end covers the whole call.
// Only for a call that got a live token (the grant), and only into that call while it is open.
// shortcut: the text comes from the browser, so a visitor could edit their own call's record; a phone deployment would bridge audio on the server.
export async function POST(request: Request) {
  const b = await request.json().catch(() => null);
  const id = String(b?.conversationId ?? "");
  const borrower = await findBorrower(String(b?.borrowerId ?? "")).catch(() => undefined);
  const text = (v: unknown) => (typeof v === "string" && v.trim().length <= MAX_CHARS ? v.trim() : null);
  const [user, reply] = [text(b?.user ?? ""), text(b?.reply)];
  if (!borrower || !/^[0-9a-f-]{36}$/i.test(id) || user === null || !reply) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  if (b?.grant !== signHistory([{ role: "user", text: `live-grant:${id}` }])) return NextResponse.json({ error: "Not a speech-to-speech call" }, { status: 403 });
  try {
    const [{ n }] = await sql`SELECT count(*)::int AS n FROM turns WHERE conversation_id = ${id}`;
    if (n + 2 > MAX_MESSAGES) return NextResponse.json({ error: "Turn limit reached" }, { status: 429 });
    await saveTurn(id, borrower.id, "voice", user || null, reply, { decision: String(b?.decision ?? "s2s").slice(0, 20), model: LIVE_MODEL });
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Turn not saved" }, { status: 409 });
  }
}
