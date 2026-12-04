import { NextResponse } from "next/server";
import { sql } from "@/lib/db";

// The browser reports its side of a voice turn after the reply starts playing; it fills the latest assistant turn of that call.
const ms = (v: unknown) => (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 60_000 ? (v as number) : null);

export async function POST(request: Request) {
  const b = await request.json().catch(() => null);
  const id = String(b?.conversationId ?? "");
  const vendor = b?.ttsVendor === "sarvam" || b?.ttsVendor === "browser" ? b.ttsVendor : null;
  const [vad, net, tts, felt] = [ms(b?.vadMs), ms(b?.netMs), ms(b?.ttsMs), ms(b?.feltMs)];
  if (!/^[0-9a-f-]{36}$/i.test(id) || !vendor || [vad, net, tts, felt].includes(null)) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  await sql`UPDATE turns SET vad_ms = ${vad}, net_ms = ${net}, tts_ms = ${tts}, felt_ms = ${felt}, tts_vendor = ${vendor}
    WHERE id = (SELECT id FROM turns WHERE conversation_id = ${id} AND role = 'assistant' AND felt_ms IS NULL AND stt_ms IS NOT NULL ORDER BY id DESC LIMIT 1)`;
  return NextResponse.json({ ok: true });
}
