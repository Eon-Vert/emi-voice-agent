import { browserTTS } from "./browser";
import type { TextToSpeech } from "./types";

export type { TextToSpeech } from "./types";

// Pick the vendor by env var. Runs in the browser, so it must be a NEXT_PUBLIC_ variable.
// Adding Sarvam Bulbul / ElevenLabs later = one adapter that plays audio from a server route.
export function getTTS(): TextToSpeech {
  const provider = process.env.NEXT_PUBLIC_TTS_PROVIDER ?? "browser";
  switch (provider) {
    case "browser":
      return browserTTS();
    default:
      throw new Error(`Unknown NEXT_PUBLIC_TTS_PROVIDER: ${provider}`);
  }
}
