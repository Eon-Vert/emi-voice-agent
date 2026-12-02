// Cost per conversation, measured from real calls in the DB (read-only).
// Run: npm run cost
// Prices checked on the vendors' official pages on 3 Dec 2026 (see docs/COST.md); update PRICES when they change.
import { neon } from "@neondatabase/serverless";
import { buildSystemPrompt } from "../src/lib/agent.ts";
import { borrowers } from "../src/lib/borrowers.ts";
import { extractionPrompt } from "../src/lib/outcome.ts";

const USD_INR = 88; // assumption, not a live rate
const PRICES = {
  geminiIn: 0.30 / 1e6, geminiOut: 2.50 / 1e6, // USD per token, Gemini 3.5 Flash-Lite paid tier
  groqLlmIn: 0.33 / 1e6, groqLlmOut: 0.71 / 1e6, // USD per token, Groq gpt-oss-120b
  groqWhisperPerSec: 0.111 / 3600, // USD per audio second, Groq whisper-large-v3
  sarvamSttPerSecInr: 0.49 / 60, // ₹ per audio second, Sarvam STT pay-as-you-go
  sarvamTtsPerCharInr: 2.0 / 1000, // ₹ per character, Sarvam Bulbul V4 Flash pay-as-you-go
};

// shortcut: tokens estimated from characters (≈4 Latin chars or ≈2 Devanagari chars per token); upgrade by logging usageMetadata from the LLM response.
const tokens = (s: string) => (s.replace(/[ऀ-ॿ]/g, "").length / 4) + ((s.match(/[ऀ-ॿ]/g)?.length ?? 0) / 2);
// shortcut: caller audio length estimated at 14 characters per second of speech + 0.8 s end-of-turn silence; upgrade by logging the clip length.
const speechSeconds = (s: string) => s.length / 14 + 0.8;

const sql = neon(process.env.DATABASE_URL!);
const calls = await sql`SELECT c.id, c.mode, c.borrower_id FROM conversations c
  WHERE EXISTS (SELECT 1 FROM turns t WHERE t.conversation_id = c.id AND t.role = 'user')`;
if (!calls.length) { console.log("No calls with a caller reply yet."); process.exit(0); }

const sum = { aiCalls: 0, inTok: 0, outTok: 0, sttSec: 0, sttBilledSec: 0, ttsChars: 0, turns: 0, voiceCalls: 0 };
const prompt = (id: string, verified: boolean) => buildSystemPrompt(borrowers.find((b) => b.id === id) ?? borrowers[0], { verified });
for (const c of calls) {
  const turns = await sql`SELECT role, text, model FROM turns WHERE conversation_id = ${c.id} ORDER BY id`;
  let history = "";
  for (const t of turns) {
    if (t.role === "assistant") {
      sum.ttsChars += t.text.length;
      // Rows saved before step 1 have no model column: count every agent turn after the opening as an AI call.
      if (t.model || (t.model === null && history)) {
        sum.aiCalls++;
        sum.inTok += tokens(prompt(c.borrower_id, true) + history);
        sum.outTok += tokens(t.text);
      }
    } else if (c.mode === "voice") {
      sum.sttSec += speechSeconds(t.text);
      sum.sttBilledSec += Math.max(10, speechSeconds(t.text)); // Groq bills at least 10 s per request
    }
    history += t.text + "\n";
    sum.turns++;
  }
  // End-of-call outcome extraction: one more LLM call over the transcript.
  sum.aiCalls++;
  sum.inTok += tokens(extractionPrompt("2026-12-03") + history);
  sum.outTok += 80;
  if (c.mode === "voice") sum.voiceCalls++;
}

const n = calls.length;
const per = Object.fromEntries(Object.entries(sum).map(([k, v]) => [k, v / n])) as typeof sum;
const inr = (usd: number) => usd * USD_INR;
const llm = inr(per.inTok * PRICES.geminiIn + per.outTok * PRICES.geminiOut);
const llmBackup = inr(per.inTok * PRICES.groqLlmIn + per.outTok * PRICES.groqLlmOut);
const stt = inr(per.sttBilledSec * PRICES.groqWhisperPerSec);
const sttSarvam = per.sttSec * PRICES.sarvamSttPerSecInr;
const tts = per.ttsChars * PRICES.sarvamTtsPerCharInr;
const f = (x: number) => `₹${x.toFixed(3)}`;

console.log(`Measured from ${n} calls (${sum.voiceCalls} voice). Per average call:`);
console.log(`  turns ${per.turns.toFixed(1)} · LLM calls ${per.aiCalls.toFixed(1)} · input tokens ${Math.round(per.inTok)} · output tokens ${Math.round(per.outTok)}`);
console.log(`  caller audio ${per.sttSec.toFixed(0)} s, billed by Groq as ${per.sttBilledSec.toFixed(0)} s (10 s minimum per turn) · agent speech ${Math.round(per.ttsChars)} characters`);
console.log(`Paid cost per call (₹, USD at ₹${USD_INR}):`);
console.log(`  LLM Gemini 3.5 Flash-Lite ${f(llm)}  (backup Groq gpt-oss-120b ${f(llmBackup)})`);
console.log(`  STT Groq whisper-large-v3 ${f(stt)}  (Sarvam STT ${f(sttSarvam)})`);
console.log(`  TTS browser ₹0  (Sarvam Bulbul V4 Flash ${f(tts)})`);
console.log(`  Total, today's stack paid: ${f(llm + stt)} · with Sarvam voice both ways: ${f(llm + sttSarvam + tts)}`);
console.log(`Free-tier ceiling: Gemini 500 requests/day ÷ ${per.aiCalls.toFixed(1)} LLM calls per call ≈ ${Math.floor(500 / per.aiCalls)} calls/day`);
