import type { TextToSpeech } from "./types";

// Sarvam Bulbul via our /api/tts route (paid credits). The page plays the audio itself, unlike speechSynthesis.
export function sarvamTTS(): TextToSpeech {
  let audio: HTMLAudioElement | null = null;
  let finish = () => {};
  return {
    name: "sarvam:bulbul-v4-flash",
    async speak(text) {
      const t0 = performance.now();
      const res = await fetch("/api/tts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "Sarvam voice failed");
      const url = URL.createObjectURL(await res.blob());
      audio = new Audio(url);
      return new Promise((resolve) => {
        let startMs = 0;
        finish = () => { URL.revokeObjectURL(url); resolve({ startMs }); };
        audio!.onplaying = () => { startMs = Math.round(performance.now() - t0); }; // includes the network fetch
        audio!.onended = audio!.onerror = () => finish();
        audio!.play().catch(() => finish());
      });
    },
    stop() {
      audio?.pause();
      finish();
    },
  };
}
