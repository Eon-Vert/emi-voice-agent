"use client";

import { useState } from "react";

type Msg = { role: "user" | "assistant"; text: string };
type BorrowerOption = { id: string; name: string; scenario: string; phoneLast4: string; language: string };

export default function Chat({ borrowers }: { borrowers: BorrowerOption[] }) {
  const [borrowerId, setBorrowerId] = useState(borrowers[0].id);
  const [history, setHistory] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [status, setStatus] = useState({ verified: false, locked: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const b = borrowers.find((x) => x.id === borrowerId)!;

  async function send(next: Msg[]) {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ borrowerId, history: next }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Request failed");
      setHistory([...next, { role: "assistant", text: data.reply }]);
      setStatus({ verified: data.verified, locked: data.locked });
    } catch (e) {
      setHistory(next);
      setError(String((e as Error).message));
    } finally {
      setBusy(false);
    }
  }

  function startCall() {
    setStatus({ verified: false, locked: false });
    send([]);
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!input.trim() || busy) return;
    const next: Msg[] = [...history, { role: "user", text: input.trim() }];
    setInput("");
    setHistory(next);
    send(next);
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-2xl flex-col gap-4 p-4">
      <h1 className="text-xl font-semibold">EMI Agent — text test</h1>

      <section className="flex flex-col gap-2 rounded border p-3 text-sm">
        <label htmlFor="borrower" className="font-medium">Test borrower (you play this person)</label>
        <select
          id="borrower"
          value={borrowerId}
          onChange={(e) => { setBorrowerId(e.target.value); setHistory([]); setError(""); }}
          className="rounded border px-2 py-1"
        >
          {borrowers.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
        <p><span className="font-medium">Scenario:</span> {b.scenario}</p>
        <p><span className="font-medium">Phone last 4 (the right answer):</span> {b.phoneLast4} · {b.language}</p>
        <p>
          <span className="font-medium">Identity:</span>{" "}
          {status.locked ? "🔒 locked (3 wrong tries)" : status.verified ? "✅ verified — agent now sees loan details" : "⏳ not verified — agent knows only the name"}
        </p>
        <button onClick={startCall} disabled={busy} className="self-start rounded bg-black px-3 py-1.5 text-white disabled:opacity-50">
          {history.length ? "Restart call" : "Start call"}
        </button>
      </section>

      <ol className="flex flex-1 flex-col gap-2" aria-live="polite">
        {history.map((m, i) => (
          <li key={i} className={`max-w-[85%] rounded px-3 py-2 ${m.role === "user" ? "self-end bg-blue-600 text-white" : "self-start bg-zinc-100 text-black"}`}>
            {m.text}
          </li>
        ))}
        {busy && <li className="self-start text-sm text-zinc-500">Agent is typing…</li>}
      </ol>

      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}

      <form onSubmit={onSubmit} className="flex gap-2">
        <label htmlFor="msg" className="sr-only">Your reply</label>
        <input
          id="msg"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={!history.length || busy}
          placeholder={history.length ? "Type your reply…" : "Press Start call first"}
          maxLength={1000}
          className="flex-1 rounded border px-3 py-2"
        />
        <button type="submit" disabled={!history.length || busy} className="rounded bg-black px-4 py-2 text-white disabled:opacity-50">Send</button>
      </form>
    </main>
  );
}
