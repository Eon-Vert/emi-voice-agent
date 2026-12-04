// Latency P50/P90 per step for voice turns, from the turns table (read-only).
// Run: npm run latency            (all voice turns with browser timings)
//      npm run latency -- 2026-12-04        (turns on or after that date, IST)
//      npm run latency -- "2026-12-04 15:30"  (turns after that time, IST, e.g. after a fix)
import { neon } from "@neondatabase/serverless";

const sql = neon(process.env.DATABASE_URL!);
const since = process.argv[2] ?? "2000-01-01";
const rows = await sql`
  SELECT tts_vendor, model,
    vad_ms, stt_ms, llm_ms, net_ms, tts_ms, felt_ms
  FROM turns
  WHERE role = 'assistant' AND felt_ms IS NOT NULL AND created_at >= (${since}::timestamp AT TIME ZONE 'Asia/Kolkata')`;

// Nearest-rank percentile: the value at or below which p% of turns fall.
export const pct = (xs: number[], p: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.max(0, Math.ceil((p / 100) * s.length) - 1)] : "–";
};

const STEPS = [
  ["End-of-speech wait (VAD)", "vad_ms"],
  ["Speech-to-text", "stt_ms"],
  ["LLM (model call)", "llm_ms"],
  ["Network + server overhead", "net_ms"],
  ["TTS to first sound", "tts_ms"],
  ["Caller waits (end of speech → first sound)", "felt_ms"],
] as const;

function table(label: string, rs: Record<string, unknown>[]) {
  console.log(`\n${label}: ${rs.length} turns`);
  console.log("| Step | P50 (ms) | P90 (ms) |\n|---|---|---|");
  for (const [name, col] of STEPS) {
    const xs = rs.map((r) => r[col]).filter((v): v is number => typeof v === "number");
    console.log(`| ${name} | ${pct(xs, 50)} | ${pct(xs, 90)} |`);
  }
}

if (process.argv[1]?.endsWith("latency.ts")) {
  table("All voice turns", rows);
  for (const v of ["browser", "sarvam"]) {
    const rs = rows.filter((r) => r.tts_vendor === v);
    if (rs.length) table(`TTS = ${v}`, rs);
  }
  if (rows.length < 50) console.log(`\nOnly ${rows.length} turns: run more voice turns before quoting P90 (aim for 50+).`);
}
