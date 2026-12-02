import Link from "next/link";
import { Suspense } from "react";
import { sql } from "@/lib/db";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// One call: outcome, feedback, callback task, and every turn with the rule that decided it and its latency.
async function Call({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return <p>Not found.</p>;
  const [[c], turns] = await Promise.all([
    sql`SELECT c.mode, c.started_at, c.ended_at, b.name, b.id AS borrower_id, o.outcome, o.promised_date::text, o.promised_amount,
          o.sentiment, o.summary, f.rating, f.comment, k.reason AS callback_reason
        FROM conversations c JOIN borrowers b ON b.id = c.borrower_id
        LEFT JOIN outcomes o ON o.conversation_id = c.id LEFT JOIN feedback f ON f.conversation_id = c.id
        LEFT JOIN callback_tasks k ON k.conversation_id = c.id
        WHERE c.id = ${id}`,
    sql`SELECT role, text, decision, model, stt_ms, llm_ms, created_at FROM turns WHERE conversation_id = ${id} ORDER BY id`,
  ]);
  if (!c) return <p>Not found.</p>;
  const ist = (d: string) => new Date(d).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
  return (
    <>
      <p className="text-sm">{c.name} ({c.borrower_id}) · {c.mode} · started {ist(c.started_at)}{c.ended_at ? ` · ended ${ist(c.ended_at)}` : " · not ended"}</p>
      {c.outcome && (
        <p className="text-sm"><b>Outcome:</b> {c.outcome}{c.promised_date ? ` · ${c.promised_date}` : ""}{c.promised_amount ? ` · ₹${c.promised_amount}` : ""} · {c.sentiment} — {c.summary}</p>
      )}
      {c.callback_reason && <p className="text-sm"><b>Callback task:</b> {c.callback_reason}</p>}
      {c.rating && <p className="text-sm"><b>Tester feedback:</b> {c.rating}/5 {c.comment ?? ""}</p>}
      <ol className="flex flex-col gap-2">
        {turns.map((t, i) => (
          <li key={i} className={`rounded border p-2 text-sm ${t.role === "assistant" ? "bg-gray-50 dark:bg-gray-900" : ""}`}>
            <b>{t.role === "assistant" ? "Agent" : "Customer"}:</b> {t.text}
            {t.role === "assistant" && (
              <div className="mt-1 text-xs text-gray-500">
                decision: {t.decision ?? "–"} · model: {t.model ?? "none (fixed reply)"} · LLM: {t.llm_ms ?? "–"} ms · STT: {t.stt_ms ?? "–"} ms
              </div>
            )}
          </li>
        ))}
      </ol>
    </>
  );
}

export default function CallPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-3 p-4">
      <Link href="/admin" className="text-sm underline">← All calls</Link>
      <h1 className="text-xl font-semibold">Call</h1>
      <Suspense fallback={<p>Loading…</p>}><Call params={params} /></Suspense>
    </main>
  );
}
