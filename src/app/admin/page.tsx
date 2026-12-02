import Link from "next/link";
import { Suspense } from "react";
import { listBorrowers, sql } from "@/lib/db";
import BorrowerForm from "./BorrowerForm";

// Admin: recent calls with outcomes and observability, then borrower profiles. Behind SITE_PASSWORD + ADMIN_PASSWORD (proxy.ts).
async function Calls() {
  const calls = await sql`SELECT c.id, c.borrower_id, b.name, c.mode, c.started_at, o.outcome, o.sentiment, o.summary,
      (SELECT count(*) FROM turns t WHERE t.conversation_id = c.id)::int AS turns,
      (SELECT round(avg(t.llm_ms))::int FROM turns t WHERE t.conversation_id = c.id) AS avg_llm_ms,
      EXISTS (SELECT 1 FROM callback_tasks k WHERE k.conversation_id = c.id AND k.status = 'open') AS callback,
      f.rating
    FROM conversations c JOIN borrowers b ON b.id = c.borrower_id
    LEFT JOIN outcomes o ON o.conversation_id = c.id LEFT JOIN feedback f ON f.conversation_id = c.id
    ORDER BY c.started_at DESC LIMIT 50`;
  if (!calls.length) return <p className="text-sm">No calls yet.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead><tr className="border-b"><th className="p-1">Started (IST)</th><th>Borrower</th><th>Mode</th><th>Turns</th><th>Avg LLM</th><th>Outcome</th><th>Callback</th><th>Rating</th><th>Summary</th></tr></thead>
        <tbody>
          {calls.map((c) => (
            <tr key={c.id} className="border-b align-top">
              <td className="p-1"><Link className="underline" href={`/admin/calls/${c.id}`}>{new Date(c.started_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}</Link></td>
              <td>{c.name}</td><td>{c.mode}</td><td>{c.turns}</td><td>{c.avg_llm_ms ? `${c.avg_llm_ms} ms` : "–"}</td>
              <td>{c.outcome ?? "(not ended)"}{c.sentiment ? ` · ${c.sentiment}` : ""}</td><td>{c.callback ? "open" : ""}</td>
              <td>{c.rating ?? ""}</td><td className="max-w-xs">{c.summary ?? ""}</td>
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
    <div className="flex flex-col gap-3">
      {borrowers.map((b) => <BorrowerForm key={b.id} b={b} />)}
      <h3 className="mt-2 font-medium">Add a borrower (mock data only)</h3>
      <BorrowerForm />
    </div>
  );
}

export default function AdminPage() {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-4">
      <h1 className="text-xl font-semibold">Admin</h1>
      <section className="flex flex-col gap-2">
        <h2 className="font-medium">Recent calls (last 50)</h2>
        <Suspense fallback={<p>Loading calls…</p>}><Calls /></Suspense>
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="font-medium">Borrower profiles</h2>
        <p className="text-xs">Mock data only: free-tier AI vendors may use inputs. Changes apply to the next call.</p>
        <Suspense fallback={<p>Loading borrowers…</p>}><Borrowers /></Suspense>
      </section>
    </main>
  );
}
