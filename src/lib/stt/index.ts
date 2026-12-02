import { groqSTT } from "./groq";
import type { SpeechToText } from "./types";

export type { SpeechToText } from "./types";

// Pick the vendor by env var. Adding Deepgram/Sarvam later = one new file + one line here.
export function getSTT(): SpeechToText {
  const provider = process.env.STT_PROVIDER ?? "groq";
  switch (provider) {
    case "groq":
      return groqSTT();
    default:
      throw new Error(`Unknown STT_PROVIDER: ${provider}`);
  }
}
