import { cleanTranscript } from "./echo";
import type { SpeechToText } from "./types";

// Groq's OpenAI-compatible Whisper endpoint: upload a file, get text back (not streaming).
export function groqSTT(): SpeechToText {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) throw new Error("GROQ_API_KEY is not set");
  const model = process.env.GROQ_STT_MODEL ?? "whisper-large-v3-turbo";

  return {
    name: `groq:${model}`,
    async transcribe(audio, language) {
      const text = await once(audio, language);
      // Auto-detect misreads short Indian-accented clips as Urdu, Punjabi, Bengali...; any script other than Latin or Devanagari is redone as Hindi.
      return !language && /[^\P{L}\p{Script=Latin}\p{Script=Devanagari}]/u.test(text) ? once(audio, "hi") : text;
    },
  };

  async function once(audio: Blob, language?: string) {
    const form = new FormData();
    form.append("file", audio, "turn.wav");
    form.append("model", model);
    if (language) form.append("language", language); // e.g. "en" or "hi"; omit = auto-detect
    // No vocabulary "prompt": live tests showed Whisper inventing sentences from it on noise. "EMI" may come out as "Miami"; the LLM copes.
    const res = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
    });
    // 429 = free-tier limit hit (20/min, 2,000/day).
    if (!res.ok) throw new Error(`Groq STT error ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const data = await res.json();
    return cleanTranscript(String(data.text ?? "")); // empty = "nobody spoke"; /api/turn then skips the LLM
  }
}
