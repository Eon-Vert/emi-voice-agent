import type { TextToSpeech } from "./types";

// Browser-only, ₹0, no network: the voices installed in the OS/browser. Quality varies by device.
function pickVoice(lang: string): SpeechSynthesisVoice | undefined {
  const voices = speechSynthesis.getVoices();
  return voices.find((v) => v.lang.replace("_", "-") === lang) ?? voices.find((v) => v.lang.startsWith(lang.slice(0, 2)));
}

export function browserTTS(): TextToSpeech {
  return {
    name: "browser-speechSynthesis",
    speak(text) {
      return new Promise((resolve) => {
        // Devanagari → Hindi voice; Roman Hinglish/English → Indian-English voice (reads "kya aap" better than a Hindi voice does).
        const lang = /[ऀ-ॿ]/.test(text) ? "hi-IN" : "en-IN";
        const u = new SpeechSynthesisUtterance(text);
        u.lang = lang;
        const voice = pickVoice(lang);
        if (voice) u.voice = voice;
        const t0 = performance.now();
        let startMs = 0;
        u.onstart = () => { startMs = Math.round(performance.now() - t0); };
        u.onend = u.onerror = () => resolve({ startMs });
        speechSynthesis.cancel(); // drop anything still queued
        speechSynthesis.speak(u);
      });
    },
    stop: () => speechSynthesis.cancel(),
  };
}
