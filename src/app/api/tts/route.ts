// Sarvam text-to-speech, called by the browser's sarvamTTS adapter. The key stays on the server.
// Costs real credits (≈ ₹2 per 1,000 characters; ₹100 free on signup, then calls fail with 402, never charged).
const MAX_CHARS = 2500; // Sarvam's REST limit

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (!text || text.length > MAX_CHARS) return Response.json({ error: "Bad request" }, { status: 400 });
  const apiKey = process.env.SARVAM_API_KEY;
  if (!apiKey) return Response.json({ error: "Sarvam voice isn't set up (SARVAM_API_KEY missing)." }, { status: 503 });

  const res = await fetch("https://api.sarvam.ai/text-to-speech", {
    method: "POST",
    headers: { "Content-Type": "application/json", "api-subscription-key": apiKey },
    body: JSON.stringify({
      text,
      language_code: /[ऀ-ॿ]/.test(text) ? "hi-IN" : "en-IN", // same Devanagari rule as the browser voice
      model: "bulbul:v4-flash",
      speaker: process.env.SARVAM_TTS_SPEAKER ?? "shubh_enhi_ads", // Hindi-English voice; must be passed explicitly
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
