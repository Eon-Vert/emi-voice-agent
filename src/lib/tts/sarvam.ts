import type { TextToSpeech } from "./types";

// Split a reply into sentence chunks so the first one can play while the rest are made.
// Very short sentences ("Okay.") join the next one. Measured 4 Dec: a 17-char clip returns in ~0.6 s, a 209-char reply in ~3-3.7 s.
export function chunkText(text: string, minChars = 15): string[] {
  const sentences = text.match(/[^.!?।]+[.!?।]+["')\]]*\s*|[^.!?।]+$/g)?.map((s) => s.trim()).filter(Boolean) ?? [];
  const chunks: string[] = [];
  for (const s of sentences) {
    const last = chunks.at(-1);
    if (last !== undefined && last.length < minChars) chunks[chunks.length - 1] = `${last} ${s}`;
    else chunks.push(s);
  }
  return chunks.length ? chunks : [text];
}

// Sarvam Bulbul via our /api/tts route (paid credits). The page plays the audio itself, unlike speechSynthesis.
// The REST API returns a whole clip, so the reply is sent one sentence at a time: the caller hears the first
// sentence as soon as it is ready, and each next sentence is fetched while the current one plays. Same characters, same cost.
export function sarvamTTS(): TextToSpeech {
  let audio: HTMLAudioElement | null = null;
  let stopped = false;
  let finish = () => {};

  const fetchClip = async (text: string) => {
    const res = await fetch("/api/tts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) });
    if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "Sarvam voice failed");
    return URL.createObjectURL(await res.blob());
  };

  const play = (url: string, onStart: () => void) =>
    new Promise<void>((resolve) => {
      audio = new Audio(url);
      finish = () => { URL.revokeObjectURL(url); resolve(); };
      audio.onplaying = onStart;
      audio.onended = audio.onerror = () => finish();
      audio.play().catch(() => finish());
    });

  return {
    name: "sarvam:bulbul-v4-flash",
    async speak(text) {
      stopped = false;
      const t0 = performance.now();
      let startMs = 0;
      const chunks = chunkText(text);
      let next = fetchClip(chunks[0]); // the first error reaches the caller, as before
      for (let i = 0; i < chunks.length && !stopped; i++) {
        let url: string;
        try { url = await next; } catch (e) { if (i === 0) throw e; break; } // a later sentence failing just ends the reply early
        if (i + 1 < chunks.length) {
          next = fetchClip(chunks[i + 1]);
          next.catch(() => {}); // handled when awaited; avoids an unhandled rejection if the call stops first
        }
        if (stopped) { URL.revokeObjectURL(url); break; }
        await play(url, () => { if (i === 0) startMs = Math.round(performance.now() - t0); }); // includes the network fetch
      }
      return { startMs };
    },
    stop() {
      stopped = true;
      audio?.pause();
      finish();
    },
  };
}
