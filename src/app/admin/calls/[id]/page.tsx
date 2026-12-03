import Link from "next/link";
import { Suspense } from "react";
import { sql } from "@/lib/db";
import { Badge, label, outcomeTone } from "../../../ui";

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
  const ist = (d: string) => new Date(d).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
  const time = (d: string) => new Date(d).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
  return (
    <>
      <div>
        <p className="font-mono text-xs text-dust">{ist(c.started_at)} · {c.mode}{c.ended_at ? "" : " · not ended"}</p>
        <h1 className="mt-3 font-serif text-5xl leading-none">{c.name}</h1>
      </div>
      <dl className="divide-y divide-line border-y border-line text-[13px]">
        <Row k="Outcome">{c.outcome ? <Badge tone={outcomeTone(c.outcome)}>{label(c.outcome)}</Badge> : <span className="text-dust">Not ended</span>}</Row>
        {c.promised_amount && <Row k="Promised"><span className="font-mono">₹{Number(c.promised_amount).toLocaleString("en-IN")}{c.promised_date ? ` by ${new Date(`${c.promised_date}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}` : ""}</span></Row>}
        {c.sentiment && <Row k="Mood"><span className="capitalize text-stone">{c.sentiment}</span></Row>}
        {c.callback_reason && <Row k="Callback"><span className="text-amber">{c.callback_reason}</span></Row>}
        {c.rating && <Row k="Tester"><span className="text-stone"><span className="font-mono text-bone">{c.rating}/5</span>{c.comment ? ` · ${c.comment}` : ""}</span></Row>}
        {c.summary && <div className="py-3 leading-relaxed text-stone">{c.summary}</div>}
      </dl>
      <section>
        <p className="eyebrow mb-3">Transcript</p>
        <ol className="border-t border-line">
          {turns.map((t, i) => (
            <li key={i} className="grid grid-cols-[4.5rem_1fr] gap-4 border-b border-line py-3 text-[14px] sm:grid-cols-[4.5rem_1fr_auto]">
              <span className="eyebrow pt-0.5">{t.role === "assistant" ? "Agent" : "Customer"}</span>
              <div>
                <p className={t.role === "assistant" ? "text-stone" : "text-bone"}>{t.text}</p>
                {t.role === "assistant" && (
                  <p className="mt-1.5 font-mono text-[11px] text-dust">
                    {[t.decision ?? "–", t.model ?? "fixed reply", t.llm_ms != null && `LLM ${t.llm_ms} ms`, t.stt_ms != null && `STT ${t.stt_ms} ms`].filter(Boolean).join(" · ")}
                  </p>
                )}
              </div>
              <span className="hidden font-mono text-[11px] text-dust sm:block">{time(t.created_at)}</span>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}

function Row({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-6 py-3">
      <dt className="text-dust">{k}</dt>
      <dd className="text-right">{children}</dd>
    </div>
  );
}

export default function CallPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-10 px-5 py-8 sm:px-8 lg:py-12">
      <header className="flex items-center justify-between border-b border-line pb-4">
        <p className="font-mono text-xs text-dust">Lumen Finance / admin / call</p>
        <Link href="/admin" className="font-mono text-xs text-stone transition hover:text-bone">← All calls</Link>
      </header>
      <Suspense fallback={<p>Loading…</p>}><Call params={params} /></Suspense>
    </main>
  );
}
