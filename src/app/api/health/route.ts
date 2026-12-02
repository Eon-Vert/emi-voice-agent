import { connection, NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { DEFAULTS, limit, type QuotaKind } from "@/lib/quota";

// One status check for monitoring: DB, both LLM vendors, STT vendor, today's usage. Behind the password gate.
// Vendor checks read the "model info" endpoint, which proves key + reachability without spending generation quota.
// 503 = something is down (alert); 200 with warnings = degraded (alert too, see .github/workflows/monitor.yml).
export async function GET() {
  await connection(); // only on a real request, never at build time
  const [db, gemini, groq] = await Promise.all([
    timed(async () => {
      const usage = await sql`SELECT kind, count FROM usage WHERE day = (now() AT TIME ZONE 'America/Los_Angeles')::date`;
      const [t] = await sql`SELECT count(*) FILTER (WHERE model IS NOT NULL)::int AS ai,
          count(*) FILTER (WHERE model LIKE 'groq:%')::int AS backup
        FROM turns WHERE role = 'assistant' AND created_at > now() - interval '24 hours'`;
      return { usage: Object.fromEntries(usage.map((u) => [u.kind, u.count])), aiTurns24h: t.ai, backupTurns24h: t.backup };
    }),
    timed(() => ping(`https://generativelanguage.googleapis.com/v1beta/models/${process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite"}`,
      { "x-goog-api-key": process.env.GEMINI_API_KEY ?? "" })),
    timed(() => ping("https://api.groq.com/openai/v1/models", { Authorization: `Bearer ${process.env.GROQ_API_KEY ?? ""}` })), // Groq = backup LLM and STT
  ]);

  const warnings: string[] = [];
  if (db.ok) {
    for (const kind of Object.keys(DEFAULTS) as QuotaKind[]) {
      const used = db.usage[kind] ?? 0;
      if (used >= 0.8 * limit(kind)) warnings.push(`${kind} at ${used}/${limit(kind)} of today's cap`);
    }
    if (db.backupTurns24h >= 5 && db.backupTurns24h > 0.2 * db.aiTurns24h) warnings.push(`backup LLM answered ${db.backupTurns24h}/${db.aiTurns24h} AI turns in 24 h: is Gemini failing?`);
  }
  const ok = db.ok && gemini.ok && groq.ok;
  const body = { ok, warnings, checks: { db, gemini, groq }, at: new Date().toISOString() };
  console.log(JSON.stringify({ event: "health", ok, warnings }));
  return NextResponse.json(body, { status: ok ? 200 : 503 });
}

async function ping(url: string, headers: Record<string, string>) {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return {};
}

// Run one check, never throw: { ok, ms, ...result } or { ok: false, ms, error }.
async function timed<T extends object>(check: () => Promise<T>) {
  const t0 = Date.now();
  try {
    const result = await check();
    return { ok: true as const, ms: Date.now() - t0, ...result };
  } catch (e) {
    return { ok: false as const, ms: Date.now() - t0, error: String(e).slice(0, 200) };
  }
}
