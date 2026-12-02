// Load test against a running site: N conversations at once, each = opening + caller turns (text only: no STT spent).
// Phase A: C parallel /api/health checks (no AI quota). Phase B: N parallel text conversations.
// Run: npm run load -- <baseUrl> <conversations> <turnsPerConversation>
// Spends AI quota: up to conversations × turns LLM requests (Gemini, overflow to Groq). Test rows are deleted afterwards.
import { neon } from "@neondatabase/serverless";
import { borrowers } from "../src/lib/borrowers.ts";

const [base = "http://localhost:3000", nArg = "10", tArg = "3", hArg = "30"] = process.argv.slice(2).filter((a) => !a.startsWith("-"));
const N = Number(nArg), T = Math.min(Number(tArg), 3), H = Number(hArg);
const CALLER = (b: (typeof borrowers)[number]) => ["Yes, speaking.", `My number ends ${b.phoneLast4}.`, "I will pay on the 10th."];

const login = await fetch(base + "/api/login", { method: "POST", redirect: "manual", body: new URLSearchParams({ password: process.env.SITE_PASSWORD ?? "" }) });
const cookie = login.headers.get("set-cookie")?.split(";")[0];
if (!cookie) throw new Error("login failed");

type Hit = { kind: "health" | "opening" | "ai"; ms: number; status: number; model?: string; decision?: string; error?: string };
const hits: Hit[] = [];
async function timed(kind: Hit["kind"], f: () => Promise<Response>) {
  const t0 = performance.now();
  const res = await f();
  const body = await res.json().catch(() => ({}));
  hits.push({ kind, ms: Math.round(performance.now() - t0), status: res.status, model: body.model, decision: body.decision, error: body.error });
  return { res, body };
}

// Phase A: concurrency of the server + DB with no AI cost.
await Promise.all(Array.from({ length: H }, () => timed("health", () => fetch(base + "/api/health", { headers: { cookie } }))));

// Phase B: N conversations at the same moment.
const ids: string[] = [];
const t0 = performance.now();
await Promise.all(Array.from({ length: N }, async (_, i) => {
  const b = borrowers[i % borrowers.length];
  const post = (history: unknown[], extra: object) => fetch(base + "/api/chat", { method: "POST", headers: { "Content-Type": "application/json", cookie }, body: JSON.stringify({ borrowerId: b.id, history, ...extra }) });
  const { res, body } = await timed("opening", () => post([], {}));
  if (!res.ok) return;
  ids.push(body.conversationId);
  let history = [{ role: "assistant", text: body.reply }], sig = body.sig;
  for (const line of CALLER(b).slice(0, T)) {
    history = [...history, { role: "user", text: line }];
    const r = await timed("ai", () => post(history, { sig, conversationId: body.conversationId }));
    if (!r.res.ok) return;
    history = [...history, { role: "assistant", text: r.body.reply }];
    sig = r.body.sig;
  }
}));
const wall = Math.round(performance.now() - t0);

const pct = (xs: number[], p: number) => xs.length ? xs.sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(p * xs.length))] : 0;
for (const kind of ["health", "opening", "ai"] as const) {
  const k = hits.filter((h) => h.kind === kind), ok = k.filter((h) => h.status === 200).map((h) => h.ms);
  const errors = Object.entries(k.filter((h) => h.status !== 200).reduce<Record<string, number>>((m, h) => ({ ...m, [`${h.status} ${h.error ?? ""}`.trim()]: (m[`${h.status} ${h.error ?? ""}`.trim()] ?? 0) + 1 }), {}));
  console.log(`${kind}: ${k.length} requests, ${ok.length} ok · p50 ${pct(ok, 0.5)} ms · p95 ${pct(ok, 0.95)} ms · max ${pct(ok, 1)} ms${errors.length ? " · errors " + JSON.stringify(errors) : ""}`);
}
const models = hits.filter((h) => h.kind === "ai" && h.model).reduce<Record<string, number>>((m, h) => ({ ...m, [h.model!]: (m[h.model!] ?? 0) + 1 }), {});
const decisions = hits.filter((h) => h.kind === "ai").reduce<Record<string, number>>((m, h) => ({ ...m, [h.decision ?? "error"]: (m[h.decision ?? "error"] ?? 0) + 1 }), {});
console.log(`conversations: ${N} at once, wall ${wall} ms · models ${JSON.stringify(models)} · decisions ${JSON.stringify(decisions)}`);

// Clean up: wait for after() saves, then delete the test conversations (turns cascade).
await new Promise((ok) => setTimeout(ok, 10_000));
if (ids.length) {
  const sql = neon(process.env.DATABASE_URL!);
  const [{ count }] = await sql`WITH d AS (DELETE FROM conversations WHERE id = ANY(${ids}::uuid[]) RETURNING 1) SELECT count(*)::int AS count FROM d`;
  console.log(`deleted ${count}/${ids.length} test conversations`);
}
