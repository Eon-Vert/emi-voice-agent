// We no longer send Whisper a vocabulary hint, but keep filtering its words: an earlier hint version leaked them into silence.
const STT_PROMPT = "EMI NACH auto-debit lakh rupees loan Lumen Finance";

const words = (s: string) => s.toLowerCase().match(/[a-z0-9]+/g) ?? [];
const PROMPT_WORDS = new Set(words(STT_PROMPT));

// True when most words came from the hint (Whisper invents them from silence/noise, sometimes plus a junk word).
// Trade-off: a very short real answer like "EMI hai?" is dropped too; the borrower is simply asked again.
export function isPromptEcho(text: string): boolean {
  const w = words(text);
  return w.length > 0 && w.filter((x) => PROMPT_WORDS.has(x)).length * 2 > w.length;
}

// Whisper's well-known phrases on silence (learned from YouTube captions). Trade-off: a real lone "Thank you." is dropped.
const SILENCE_PHRASES = new Set(["thank you", "thanks", "thank you for watching", "thanks for watching", "you", "bye", "okay"]);

// What /api/turn should treat as the borrower's words: "" means nobody really spoke.
export function cleanTranscript(text: string): string {
  const t = text.trim();
  const normal = words(t).join(" ");
  return isPromptEcho(t) || SILENCE_PHRASES.has(normal) || !/[\p{L}\p{N}]/u.test(t) ? "" : t; // \p{L} keeps Devanagari (Hindi) too
}
