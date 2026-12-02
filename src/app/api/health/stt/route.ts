import { NextResponse } from "next/server";
import { getSTT } from "@/lib/stt";

const MAX_BYTES = 2_000_000; // ~1 min of compressed audio; also under Vercel's 4.5 MB body limit

// Health check: POST an audio file as form field "audio", get the transcript. Behind the password gate.
export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const audio = form?.get("audio");
  if (!(audio instanceof Blob) || audio.size === 0 || audio.size > MAX_BYTES) {
    return NextResponse.json({ ok: false, error: "Send one audio file under 2 MB as 'audio'" }, { status: 400 });
  }
  const started = Date.now();
  try {
    const stt = getSTT();
    const text = await stt.transcribe(audio);
    return NextResponse.json({ ok: true, provider: stt.name, ms: Date.now() - started, text });
  } catch (e) {
    return NextResponse.json({ ok: false, error: String(e) }, { status: 502 });
  }
}
