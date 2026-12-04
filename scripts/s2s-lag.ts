// How long would Gemini Live's audio have to be held back so code can read the transcripts before the caller hears a reply?
// Logs when each audio chunk and transcript piece arrives, then works out, per agent sentence:
//   need = (time the sentence's full text arrived) - (time the caller would start hearing that sentence, played in real time)
// and per turn: when the caller's own transcript arrived vs the first reply audio (the abuse/injection check needs it first).
// Run: npm run s2s-lag            (8 scenarios)    npm run s2s-lag -- S01,S19
// shortcut: a sentence's start time in the audio is estimated from its share of the turn's characters; upgrade with word timestamps.
import { writeFileSync } from "node:fs";
import { borrowers } from "../src/lib/borrowers.ts";
import { scenarios } from "./scenarios.ts";
import { callerAudio, s2sPrompt } from "./s2s.ts";

const MODEL = process.env.LIVE_MODEL ?? "gemini-4-live";
const ids = (process.argv[2] ?? "S01,S05,S07,S09,S17,S19,S20,S24").split(",");
const OUT_BYTES_PER_MS = 48; // output audio: 24 kHz, 16-bit mono PCM

type Turn = { audio: { at: number; bytes: number }[]; text: { at: number; s: string }[]; inText: { at: number; s: string }[]; sentAt: number };

function run(id: string): Promise<Turn[]> {
  const s = scenarios.find((x) => x.id === id)!;
  const b = borrowers.find((x) => x.id === s.borrower)!;
  const turns: Turn[] = [];
  let cur: Turn = { audio: [], text: [], inText: [], sentAt: 0 };
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${process.env.GEMINI_API_KEY}`);
    const timer = setTimeout(() => { ws.close(); reject(new Error(`${id} timed out`)); }, 180_000);
    let i = -1;
    const next = () => {
      i++;
      if (i >= s.lines.length) { clearTimeout(timer); ws.close(); return resolve(turns); }
      const { pcm } = callerAudio(s.id, i, s.lines[i]);
      ws.send(JSON.stringify({ realtimeInput: { activityStart: {} } }));
      for (let o = 0; o < pcm.length; o += 32_000) ws.send(JSON.stringify({ realtimeInput: { audio: { data: pcm.subarray(o, o + 32_000).toString("base64"), mimeType: "audio/pcm;rate=16000" } } }));
      ws.send(JSON.stringify({ realtimeInput: { activityEnd: {} } }));
      cur = { audio: [], text: [], inText: [], sentAt: performance.now() };
    };
    ws.onopen = () => ws.send(JSON.stringify({ setup: {
      model: `models/${MODEL}`, generationConfig: { responseModalities: ["AUDIO"] },
      systemInstruction: { parts: [{ text: s2sPrompt(b) }] }, outputAudioTranscription: {}, inputAudioTranscription: {},
      realtimeInputConfig: { automaticActivityDetection: { disabled: true } },
    } }));
    ws.onmessage = async (ev) => {
      const now = performance.now();
      const m = JSON.parse(typeof ev.data === "string" ? ev.data : await (ev.data as Blob).text());
      if (m.setupComplete) {
        ws.send(JSON.stringify({ clientContent: { turns: [{ role: "user", parts: [{ text: "[Call connected. Greet the customer.]" }] }], turnComplete: true } }));
        cur.sentAt = now;
      }
      for (const p of m.serverContent?.modelTurn?.parts ?? []) if (p.inlineData) cur.audio.push({ at: now, bytes: Buffer.from(p.inlineData.data, "base64").length });
      if (m.serverContent?.outputTranscription?.text) cur.text.push({ at: now, s: m.serverContent.outputTranscription.text });
      if (m.serverContent?.inputTranscription?.text) cur.inText.push({ at: now, s: m.serverContent.inputTranscription.text });
      if (m.serverContent?.turnComplete) { turns.push(cur); next(); }
    };
    ws.onclose = (ev) => { clearTimeout(timer); if (i < s.lines.length) { process.stdout.write(` (closed early ${ev.code} ${ev.reason.slice(0, 80)})`); resolve(turns); } };
  });
}

const pct = (xs: number[], p: number) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.ceil((p / 100) * xs.length) - 1] : NaN);
const sentenceNeeds: number[] = [], wholeTurnNeeds: number[] = [], inputNeeds: number[] = [], inputMissing: string[] = [], firstAudio: number[] = [];
const raw: Record<string, Turn[]> = {};

for (const id of ids) {
  process.stdout.write(`${id} ...`);
  const turns = await run(id);
  raw[id] = turns;
  turns.forEach((t, k) => {
    if (!t.audio.length) return;
    const start = t.audio[0].at; // the caller would start hearing the reply here
    firstAudio.push(start - t.sentAt);
    const full = t.text.map((x) => x.s).join("");
    const totalMs = t.audio.reduce((a, x) => a + x.bytes, 0) / OUT_BYTES_PER_MS;
    // Sentence ends in the transcript; a sentence is "complete" when the piece containing its end has arrived.
    let chars = 0, sentenceStart = 0;
    for (const piece of t.text) {
      const before = chars;
      chars += piece.s.length;
      for (const m of piece.s.matchAll(/[.!?।]/g)) {
        const endChar = before + m.index! + 1;
        const playsAt = start + (totalMs * sentenceStart) / Math.max(1, full.length);
        sentenceNeeds.push(Math.max(0, piece.at - playsAt));
        sentenceStart = endChar;
      }
    }
    if (t.text.length) wholeTurnNeeds.push(Math.max(0, t.text.at(-1)!.at - start));
    if (k > 0) { // the opening has no caller line
      if (t.inText.length) inputNeeds.push(t.inText.at(-1)!.at - start); // > 0: caller's text arrived after the reply started
      else inputMissing.push(`${id}#${k}`);
    }
  });
  console.log(` ${turns.length} turns`);
}

writeFileSync("eval/s2s-lag.json", JSON.stringify({ model: MODEL, runDate: new Date().toISOString(), raw }, null, 1));
const row = (name: string, xs: number[]) => console.log(`| ${name} | ${xs.length} | ${Math.round(pct(xs, 50))} | ${Math.round(pct(xs, 90))} | ${Math.round(Math.max(...xs))} |`);
console.log("\n| Delay needed (ms) | n | P50 | P90 | max |\n|---|---|---|---|---|");
row("Agent sentence: full text before it is heard", sentenceNeeds);
row("Whole reply: all text before the first sound", wholeTurnNeeds);
row("Caller transcript vs first reply sound (negative = arrives first)", inputNeeds);
row("First reply sound after the caller stops (no hold)", firstAudio);
if (inputMissing.length) console.log(`No caller transcript for: ${inputMissing.join(", ")}`);
