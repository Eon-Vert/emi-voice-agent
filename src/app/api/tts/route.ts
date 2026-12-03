// Sarvam text-to-speech, called by the browser's sarvamTTS adapter. The key stays on the server.
import { cookies } from "next/headers";
import { VOICE_COOKIE, authToken } from "@/lib/auth";
import { quotaResponse, takeQuota } from "@/lib/quota";

// Costs real credits (≈ ₹2 per 1,000 characters; ₹100 free on signup, then calls fail with 402, never charged).
const MAX_CHARS = 2500; // Sarvam's REST limit

export async function POST(request: Request) {
  // Paid voice: only for browsers that entered VOICE_PASSWORD (/api/voice-unlock).
  const unlocked = !!process.env.VOICE_PASSWORD && (await cookies()).get(VOICE_COOKIE)?.value === (await authToken("voice"));
  if (!unlocked) return Response.json({ error: "The Sarvam voice needs its password. Switch the voice to Free." }, { status: 403 });
  const body = await request.json().catch(() => null);
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (!text || text.length > MAX_CHARS) return Response.json({ error: "Bad request" }, { status: 400 });
  const apiKey = process.env.SARVAM_API_KEY;
  if (!apiKey) return Response.json({ error: "Sarvam voice isn't set up (SARVAM_API_KEY missing)." }, { status: 503 });

  const hindi = /[ऀ-ॿ]/.test(text); // same Devanagari rule as the browser voice
  try {
    if (!(await takeQuota("sarvam_chars", text.length))) return quotaResponse("sarvam_chars");
  } catch (e) {
    console.error(e); // fail closed: no quota check, no paid call
    return Response.json({ error: "Couldn't check the voice allowance. Switch Voice to Browser." }, { status: 503 });
  }
  const res = await fetch("https://api.sarvam.ai/text-to-speech", {
    method: "POST",
    headers: { "Content-Type": "application/json", "api-subscription-key": apiKey },
    body: JSON.stringify({
      text,
      language_code: hindi ? "hi-IN" : "en-IN",
      model: "bulbul:v4-flash",
      // Roopa: "recovery" style for Hindi, conversational for English / Roman Hinglish. Must be passed explicitly.
      speaker: hindi ? (process.env.SARVAM_TTS_SPEAKER_HI ?? "roopa_hi_recovery") : (process.env.SARVAM_TTS_SPEAKER_EN ?? "roopa_en_conversational"),
      output_audio_codec: "mp3", // ~10x smaller than wav
    }),
  });
  if (!res.ok) {
    console.error("Sarvam TTS", res.status, (await res.text()).slice(0, 300));
    const error = res.status === 402 ? "Sarvam credits are used up. Switch the voice to Browser."
      : res.status === 429 ? "Sarvam is busy. Wait a moment and retry." : "Sarvam voice failed. Switch the voice to Browser.";
    return Response.json({ error }, { status: res.status === 429 ? 429 : 502 });
  }
  const { audios } = await res.json();
  return new Response(Buffer.from(audios[0], "base64"), { headers: { "Content-Type": "audio/mpeg" } });
}
