import { connection, NextResponse } from "next/server";
import { getLLM } from "@/lib/llm";

// Health check: proves the LLM key, model and adapter work. Behind the password gate.
// Each visit uses 1 of the 500 free daily requests.
export async function GET() {
  await connection(); // run only on a real request, never while `next build` prerenders (that would spend quota)
  const started = Date.now();
  try {
    const llm = getLLM();
    const reply = await llm.reply("Reply with exactly one short sentence.", [
      { role: "user", text: "Say hello to an EMI customer in Hinglish." },
    ]);
    return NextResponse.json({ ok: true, provider: llm.name, ms: Date.now() - started, reply });
  } catch (e) {
    return NextResponse.json({ ok: false, error: String(e) }, { status: 502 });
  }
}
