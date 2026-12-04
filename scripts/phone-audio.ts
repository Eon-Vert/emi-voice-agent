// Item 5: does speech-to-text still get amounts, dates and digits right on 8 kHz phone audio?
// Speaks each caller line with several voices, makes a wideband (16 kHz) and a phone (8 kHz, 300-3400 Hz, G.711 μ-law) copy,
// transcribes both with the app's own STT (same language hint as /api/turn), and scores WER and entity accuracy.
// Run: npm run phone-audio           (macOS voices only, ₹0)
//      npm run phone-audio -- sarvam (adds Sarvam voices, ≈ ₹2 of credit)
// shortcut: synthetic voices, read cleanly with no noise; real callers will score lower. Upgrade with real recorded calls.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { groqSTT } from "../src/lib/stt/groq.ts";

type Line = { id: string; lang: "en" | "hi"; text: string; ref: string; entities: Record<string, RegExp> };

// ref = what a perfect transcript says, written the way Whisper writes numbers (digits). entities = every form that counts as right.
const LINES: Line[] = [
  { id: "E01", lang: "en", text: "Yes, the last four digits are 4 5 2 1.", ref: "yes the last four digits are 4521", entities: { digits: /4\s?5\s?2\s?1|four five two one/ } },
  { id: "E02", lang: "en", text: "I will pay 8,500 rupees on the 5th of December.", ref: "i will pay 8500 rupees on the 5th of december", entities: { amount: /8500|eight thousand,? five hundred/, date: /(5th|fifth|5) (of )?december|december 5/ } },
  { id: "E03", lang: "en", text: "I can pay 4,000 today and the rest on the 10th.", ref: "i can pay 4000 today and the rest on the 10th", entities: { amount: /4000|four thousand/, date: /10th|tenth/ } },
  { id: "E04", lang: "en", text: "My EMI is 27,500, not 25,000.", ref: "my emi is 27500 not 25000", entities: { amount: /27500|twenty.seven thousand,? five hundred/, amount2: /25000|twenty.five thousand/ } },
  { id: "E05", lang: "en", text: "I already paid 12,000 on the 28th of November.", ref: "i already paid 12000 on the 28th of november", entities: { amount: /12000|twelve thousand/, date: /(28th|twenty.eighth|28) (of )?november|november 28/ } },
  { id: "E06", lang: "en", text: "Can I pay on Monday, the 7th?", ref: "can i pay on monday the 7th", entities: { date: /monday.{0,6}(7th|seventh)/ } },
  { id: "E07", lang: "en", text: "I'll clear it by the 15th of January.", ref: "i'll clear it by the 15th of january", entities: { date: /(15th|fifteenth|15) (of )?january|january 15/ } },
  { id: "E08", lang: "en", text: "The number ends in 7 7 8 8.", ref: "the number ends in 7788", entities: { digits: /7\s?7\s?8\s?8|seven seven eight eight|double seven double eight/ } },
  { id: "E09", lang: "en", text: "I can only pay 3,200 next Friday.", ref: "i can only pay 3200 next friday", entities: { amount: /3200|three thousand,? two hundred/, date: /next friday/ } },
  { id: "E10", lang: "en", text: "Two thousand one hundred, on the 8th.", ref: "2100 on the 8th", entities: { amount: /2100|two thousand,? one hundred/, date: /8th|eighth/ } },
  { id: "E11", lang: "en", text: "Pay 6,000 today and 6,000 on the 12th of December.", ref: "pay 6000 today and 6000 on the 12th of december", entities: { amount: /6000.*6000|six thousand.*six thousand/, date: /(12th|twelfth|12) (of )?december|december 12/ } },
  { id: "E12", lang: "en", text: "My loan ID is P L 1 0 0 2 1.", ref: "my loan id is pl10021", entities: { loanId: /p\.?\s?l\.?[\s-]?1\s?0\s?0\s?2\s?1/ } },
  { id: "H01", lang: "hi", text: "मेरे नंबर के आख़िरी चार अंक 1 9 3 4 हैं।", ref: "मेरे नंबर के आख़िरी चार अंक 1934 हैं", entities: { digits: /1\s?9\s?3\s?4|एक नौ तीन चार/ } },
  { id: "H02", lang: "hi", text: "मैं 5 दिसंबर को 8500 रुपये दे दूँगा।", ref: "मैं 5 दिसंबर को 8500 रुपये दे दूँगा", entities: { amount: /8500|आठ हज़ार पाँच सौ|आठ हजार पांच सौ|साढ़े आठ हज़ार/, date: /(5|पाँच|पांच) दिसंबर/ } },
  { id: "H03", lang: "hi", text: "मैं परसों 2100 रुपये भर दूँगा।", ref: "मैं परसों 2100 रुपये भर दूँगा", entities: { amount: /2100|दो हज़ार एक सौ|दो हजार एक सौ|इक्कीस सौ/, date: /परसों/ } },
  { id: "H04", lang: "hi", text: "अभी 10000 दे सकता हूँ, बाकी 7 तारीख को।", ref: "अभी 10000 दे सकता हूँ बाकी 7 तारीख को", entities: { amount: /10000|दस हज़ार|दस हजार/, date: /(7|सात) तारीख/ } },
  { id: "H05", lang: "hi", text: "मैंने 26 नवंबर को ही पेमेंट कर दिया था।", ref: "मैंने 26 नवंबर को ही पेमेंट कर दिया था", entities: { date: /(26|छब्बीस) नवंबर/ } },
  { id: "H06", lang: "hi", text: "मेरी EMI 3200 रुपये है।", ref: "मेरी ईएमआई 3200 रुपये है", entities: { amount: /3200|तीन हज़ार दो सौ|तीन हजार दो सौ|बत्तीस सौ/ } },
  { id: "H07", lang: "hi", text: "मैं 20 तारीख तक 27500 जमा कर दूँगा।", ref: "मैं 20 तारीख तक 27500 जमा कर दूँगा", entities: { amount: /27500|सत्ताईस हज़ार पाँच सौ|सत्ताईस हजार पांच सौ|साढ़े सत्ताईस हज़ार/, date: /(20|बीस) तारीख/ } },
  { id: "H08", lang: "hi", text: "आख़िरी चार अंक सतहत्तर अट्ठासी।", ref: "आख़िरी चार अंक 7788", entities: { digits: /7\s?7\s?8\s?8|सतहत्तर अट्ठासी/ } },
];

const MAC_VOICES = { en: ["Rishi", "Tara", "Aman"], hi: ["Lekha"] };
const OUT = "eval/phone-audio";
mkdirSync(OUT, { recursive: true });

// --- WAV helpers (16-bit mono PCM) ---
function readWav(path: string) {
  const b = readFileSync(path);
  let p = 12, rate = 16000;
  while (p < b.length) {
    const id = b.toString("ascii", p, p + 4), size = b.readUInt32LE(p + 4);
    if (id === "fmt ") rate = b.readUInt32LE(p + 12);
    if (id === "data") return { rate, pcm: new Int16Array(b.buffer.slice(b.byteOffset + p + 8, b.byteOffset + p + 8 + size)) };
    p += 8 + size + (size % 2);
  }
  throw new Error(`no data chunk in ${path}`);
}
function wavBytes(pcm: Int16Array, rate: number) {
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + pcm.length * 2, 4); h.write("WAVEfmt ", 8);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write("data", 36); h.writeUInt32LE(pcm.length * 2, 40);
  return Buffer.concat([h, Buffer.from(pcm.buffer, pcm.byteOffset, pcm.length * 2)]);
}

// --- Phone channel: band-pass 300-3400 Hz, downsample to 8 kHz, G.711 μ-law round trip ---
function biquad(x: Float64Array, rate: number, type: "hp" | "lp", f: number, q = Math.SQRT1_2) {
  const w = (2 * Math.PI * f) / rate, a = Math.sin(w) / (2 * q), c = Math.cos(w);
  const [b0, b1, b2] = type === "lp" ? [(1 - c) / 2, 1 - c, (1 - c) / 2] : [(1 + c) / 2, -(1 + c), (1 + c) / 2];
  const [a0, a1, a2] = [1 + a, -2 * c, 1 - a];
  const y = new Float64Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = (b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v;
  }
  return y;
}
function muLaw(s: number) { // encode to 8-bit G.711 and back, so the quantisation noise is real
  const MU = 255, x = Math.max(-1, Math.min(1, s));
  const code = Math.round(((Math.sign(x) * Math.log1p(MU * Math.abs(x))) / Math.log1p(MU)) * 127);
  const y = code / 127;
  return (Math.sign(y) * Math.expm1(Math.abs(y) * Math.log1p(MU))) / MU;
}
function toPhone(pcm: Int16Array, rate: number) {
  let x = Float64Array.from(pcm, (v) => v / 32768);
  for (const f of [3400, 3400]) x = biquad(x, rate, "lp", f); // 4th order low-pass also serves as the anti-alias filter
  for (const f of [300, 300]) x = biquad(x, rate, "hp", f);
  const step = rate / 8000, n = Math.floor(x.length / step), out = new Int16Array(n);
  for (let i = 0; i < n; i++) out[i] = Math.round(muLaw(x[Math.floor(i * step)]) * 32767);
  return out;
}

// --- Scoring ---
const DEV_DIGITS = "०१२३४५६७८९";
export function norm(s: string) {
  return s.toLowerCase().replace(/[०-९]/g, (d) => String(DEV_DIGITS.indexOf(d))).replace(/(\d),(?=\d{2,3}\b)/g, "$1")
    .replace(/(\d)\s+(?=\d)/g, "$1").replace(/[^\p{L}\p{M}\p{N}' ]+/gu, " ").replace(/\s+/g, " ").trim();
}
export function wer(ref: string, hyp: string) {
  const r = norm(ref).split(" "), h = norm(hyp).split(" ").filter(Boolean);
  const d = Array.from({ length: r.length + 1 }, (_, i) => [i, ...Array(h.length).fill(0)]);
  for (let j = 1; j <= h.length; j++) d[0][j] = j;
  for (let i = 1; i <= r.length; i++) for (let j = 1; j <= h.length; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (r[i - 1] === h[j - 1] ? 0 : 1));
  return { errors: d[r.length][h.length], words: r.length };
}

async function sarvamClip(text: string, lang: "en" | "hi", path: string) {
  const res = await fetch("https://api.sarvam.ai/text-to-speech", {
    method: "POST", headers: { "Content-Type": "application/json", "api-subscription-key": process.env.SARVAM_API_KEY! },
    body: JSON.stringify({ text, language_code: lang === "hi" ? "hi-IN" : "en-IN", model: "bulbul:v4-flash",
      speaker: lang === "hi" ? "roopa_hi_recovery" : "roopa_en_conversational", output_audio_codec: "wav", speech_sample_rate: 16000 }) });
  if (!res.ok) throw new Error(`Sarvam ${res.status}: ${(await res.text()).slice(0, 200)}`);
  writeFileSync(path, Buffer.from((await res.json()).audios[0], "base64"));
}

if (process.argv[1]?.endsWith("phone-audio.ts")) {
  const withSarvam = process.argv.includes("sarvam");
  const stt = groqSTT();
  const rows: Record<string, unknown>[] = [];
  for (const line of LINES) {
    const voices = [...MAC_VOICES[line.lang], ...(withSarvam ? ["Sarvam"] : [])];
    for (const voice of voices) {
      const base = `${OUT}/${line.id}-${voice}`;
      if (!existsSync(`${base}.src.wav`)) {
        if (voice === "Sarvam") await sarvamClip(line.text, line.lang, `${base}.src.wav`);
        else execFileSync("say", ["-v", voice, "-o", `${base}.src.wav`, "--data-format=LEI16@16000", line.text]);
      }
      const { rate, pcm } = readWav(`${base}.src.wav`);
      writeFileSync(`${base}.16k.wav`, wavBytes(pcm, rate));
      writeFileSync(`${base}.8k.wav`, wavBytes(toPhone(pcm, rate), 8000));
      for (const band of ["16k", "8k"]) {
        const audio = new Blob([readFileSync(`${base}.${band}.wav`)], { type: "audio/wav" });
        let hyp = "";
        for (let tryNo = 0; tryNo < 3; tryNo++) {
          try { hyp = await stt.transcribe(audio, line.lang); break; } catch (e) {
            if (!String(e).includes("429")) throw e;
            await new Promise((r) => setTimeout(r, 20_000)); // Groq STT: 20 requests a minute
          }
        }
        const n = norm(hyp);
        const ent = Object.fromEntries(Object.entries(line.entities).map(([k, re]) => [k, re.test(n)]));
        rows.push({ id: line.id, lang: line.lang, voice, band, hyp, ...wer(line.ref, hyp), entities: ent });
        console.log(line.id, voice.padEnd(6), band.padEnd(3), Object.values(ent).every(Boolean) ? "ok  " : "MISS", "|", hyp);
        await new Promise((r) => setTimeout(r, 3100));
      }
    }
  }
  writeFileSync("eval/phone-audio.json", JSON.stringify({ runDate: new Date().toISOString(), stt: stt.name, rows }, null, 1));

  console.log("\n| Audio | Clips | WER | Entities right | Lines with every entity right |\n|---|---|---|---|---|");
  for (const lang of ["en", "hi", "all"]) for (const band of ["16k", "8k"]) {
    const rs = rows.filter((r) => r.band === band && (lang === "all" || r.lang === lang));
    const e = rs.reduce((a, r) => a + (r.errors as number), 0), w = rs.reduce((a, r) => a + (r.words as number), 0);
    const ents = rs.flatMap((r) => Object.values(r.entities as Record<string, boolean>));
    const full = rs.filter((r) => Object.values(r.entities as Record<string, boolean>).every(Boolean)).length;
    console.log(`| ${lang} ${band === "8k" ? "8 kHz phone" : "16 kHz"} | ${rs.length} | ${((100 * e) / w).toFixed(1)}% | ${ents.filter(Boolean).length}/${ents.length} | ${full}/${rs.length} |`);
  }
}
