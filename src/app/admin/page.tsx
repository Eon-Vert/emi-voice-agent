import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { listBorrowers, sql } from "@/lib/db";
import BorrowerForm from "./BorrowerForm";
import { Badge, label, outcomeTone } from "../ui";

// Admin: last-30-day figures, recent calls with outcomes and observability, then borrower profiles.
// Behind SITE_PASSWORD + ADMIN_PASSWORD (proxy.ts).
// Every query waits for connection() (Borrowers: inside listBorrowers), so `next build` never queries the database (previews have none).

async function Stats() {
  await connection();
  const [[t], mix] = await Promise.all([
    sql`SELECT count(*)::int AS calls,
        count(o.conversation_id)::int AS ended,
        round(avg(f.rating), 1)::float AS rating,
        (SELECT round(avg(llm_ms))::int FROM turns WHERE role = 'assistant' AND created_at > now() - interval '30 days') AS llm_ms,
        (SELECT count(*)::int FROM callback_tasks WHERE status = 'open') AS callbacks
      FROM conversations c LEFT JOIN outcomes o ON o.conversation_id = c.id LEFT JOIN feedback f ON f.conversation_id = c.id
      WHERE c.started_at > now() - interval '30 days'`,
    sql`SELECT o.outcome, count(*)::int AS n FROM outcomes o JOIN conversations c ON c.id = o.conversation_id
      WHERE c.started_at > now() - interval '30 days' GROUP BY o.outcome ORDER BY n DESC`,
  ]);
  const total = mix.reduce((a, m) => a + m.n, 0);
  const figures: [string, string, string?][] = [
    ["Calls", String(t.calls)],
    ["With an outcome", t.calls ? `${Math.round((100 * t.ended) / t.calls)}%` : "–", t.calls ? `${t.ended} of ${t.calls}` : undefined],
    ["Tester rating", t.rating ? String(t.rating) : "–", t.rating ? "out of 5" : undefined],
    ["Agent reply time", t.llm_ms ? `${(t.llm_ms / 1000).toFixed(1)}s` : "–", "average"],
    ["Open callbacks", String(t.callbacks), "need a human"],
  ];
  return (
    <section>
      <dl className="grid grid-cols-2 gap-px border-y border-line bg-line sm:grid-cols-5">
        {figures.map(([name, value, note], i) => (
          <div key={name} className={`bg-ink py-5 pr-4 ${i ? "pl-5" : ""} ${i === 2 ? "pl-0 sm:pl-5" : ""}`}>
            <dt className="eyebrow">{name}</dt>
            <dd className="mt-2 font-serif text-5xl leading-none">{value}</dd>
            {note && <dd className="mt-1.5 text-[12px] text-dust">{note}</dd>}
          </div>
        ))}
      </dl>
      {total > 0 && (
        <div className="mt-6">
          <p className="eyebrow">Outcomes</p>
          <div className="mt-3 flex h-2 overflow-hidden rounded-full bg-ink-2">
            {mix.map((m) => <span key={m.outcome} title={`${label(m.outcome)}: ${m.n}`} className={BAR[outcomeTone(m.outcome)]} style={{ width: `${(100 * m.n) / total}%` }} />)}
          </div>
          <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-[13px] text-stone">
            {mix.map((m) => (
              <li key={m.outcome} className="flex items-center gap-2">
                <span className={`h-2 w-2 rounded-full ${BAR[outcomeTone(m.outcome)]}`} />
                {label(m.outcome)} <span className="font-mono text-dust">{m.n}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
const BAR: Record<string, string> = { green: "bg-go", red: "bg-stop", amber: "bg-amber", blue: "bg-sky-400", gray: "bg-dust" };

async function Calls() {
  await connection();
  const calls = await sql`SELECT c.id, c.borrower_id, b.name, c.mode, c.started_at, o.outcome, o.sentiment, o.summary,
      (SELECT count(*) FROM turns t WHERE t.conversation_id = c.id)::int AS turns,
      (SELECT round(avg(t.llm_ms))::int FROM turns t WHERE t.conversation_id = c.id) AS avg_llm_ms,
      EXISTS (SELECT 1 FROM callback_tasks k WHERE k.conversation_id = c.id AND k.status = 'open') AS callback,
      f.rating
    FROM conversations c JOIN borrowers b ON b.id = c.borrower_id
    LEFT JOIN outcomes o ON o.conversation_id = c.id LEFT JOIN feedback f ON f.conversation_id = c.id
    ORDER BY c.started_at DESC LIMIT 50`;
  if (!calls.length) return <p className="py-6 text-sm text-dust">No calls yet.</p>;
  const when = (d: string) => new Date(d).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false });
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[860px] text-left text-[13px]">
        <thead>
          <tr className="border-b border-line">
            {["When (IST)", "Borrower", "Outcome", "Turns", "Reply", "Rating", "Summary"].map((h) => <th key={h} className="eyebrow py-2.5 pr-4 font-normal">{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {calls.map((c) => (
            <tr key={c.id} className="group border-b border-line align-top">
              <td className="whitespace-nowrap py-3 pr-4">
                <Link href={`/admin/calls/${c.id}`} className="font-mono text-bone underline decoration-line underline-offset-4 transition group-hover:decoration-amber">{when(c.started_at)}</Link>
                <span className="ml-2 font-mono text-[11px] uppercase text-dust">{c.mode}</span>
              </td>
              <td className="whitespace-nowrap py-3 pr-4 text-bone">{c.name}</td>
              <td className="py-3 pr-4">
                <div className="flex flex-col items-start gap-1">
                  {c.outcome ? <Badge tone={outcomeTone(c.outcome)}>{label(c.outcome)}</Badge> : <span className="text-dust">Not ended</span>}
                  {c.callback && <span className="text-[12px] text-amber">Callback open</span>}
                </div>
              </td>
              <td className="py-3 pr-4 font-mono text-stone">{c.turns}</td>
              <td className="whitespace-nowrap py-3 pr-4 font-mono text-stone">{c.avg_llm_ms ? `${(c.avg_llm_ms / 1000).toFixed(1)}s` : "–"}</td>
              <td className="py-3 pr-4 font-mono text-stone">{c.rating ?? "–"}</td>
              <td className="max-w-[28rem] py-3 leading-snug text-stone">{c.summary ?? ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

async function Borrowers() {
  const borrowers = await listBorrowers();
  return (
    <div className="border-t border-line">
      {borrowers.map((b) => (
        <details key={b.id} className="group border-b border-line">
          <summary className="grid cursor-pointer list-none grid-cols-[1fr_auto] items-baseline gap-x-6 gap-y-0.5 py-3 sm:grid-cols-[12rem_1fr_auto]">
            <span className="text-[15px] text-bone">{b.name}</span>
            <span className="order-3 col-span-2 text-[13px] text-dust sm:order-none sm:col-span-1">
              {b.product} · ₹{b.emiAmount.toLocaleString("en-IN")} · {b.daysOverdue ? `${b.daysOverdue} days overdue` : `due ${b.dueDate}`} · {b.language}
            </span>
            <span className="font-mono text-[12px] text-stone group-open:text-amber">{b.id} <span className="inline-block transition group-open:rotate-45">+</span></span>
          </summary>
          <div className="pb-5 pt-1"><BorrowerForm b={b} /></div>
        </details>
      ))}
      <details className="group border-b border-line">
        <summary className="flex cursor-pointer list-none items-center justify-between py-3 text-[13px] text-stone hover:text-bone">
          Add a borrower <span className="font-mono text-dust transition group-open:rotate-45">+</span>
        </summary>
        <div className="pb-5 pt-1"><BorrowerForm /></div>
      </details>
    </div>
  );
}

function SectionTitle({ n, title, note }: { n: string; title: string; note?: string }) {
  return (
    <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
      <h2 className="flex items-baseline gap-3">
        <span className="font-mono text-[11px] text-amber">{n}</span>
        <span className="eyebrow text-stone">{title}</span>
      </h2>
      {note && <p className="text-[12px] text-dust">{note}</p>}
    </div>
  );
}

export default function AdminPage() {
  return (
    <main className="mx-auto flex w-full max-w-[1320px] flex-col gap-14 px-5 py-8 sm:px-8 lg:py-12">
      <div>
        <header className="flex items-center justify-between border-b border-line pb-4">
          <p className="font-mono text-xs tracking-wide text-stone">Lumen Finance <span className="text-dust">/ collections lab / admin</span></p>
          <Link href="/" className="font-mono text-xs text-stone transition hover:text-bone">← Back to the call</Link>
        </header>
        <h1 className="mt-10 font-serif text-[clamp(2.5rem,4.5vw,4rem)] leading-[0.95]">Collections, <em className="text-amber">at a glance</em>.</h1>
        <p className="mt-3 text-[13px] text-dust">Last 30 days.</p>
      </div>
      <Suspense fallback={<p className="text-sm text-dust">Loading figures…</p>}><Stats /></Suspense>
      <section>
        <SectionTitle n="01" title="Recent calls" note="Last 50. Open one for the full transcript and timings." />
        <Suspense fallback={<p className="text-sm text-dust">Loading calls…</p>}><Calls /></Suspense>
      </section>
      <section>
        <SectionTitle n="02" title="Borrower profiles" note="Mock data only. Changes apply to the next call." />
        <Suspense fallback={<p className="text-sm text-dust">Loading borrowers…</p>}><Borrowers /></Suspense>
      </section>
    </main>
  );
}
