"use client";

import { useEffect, useRef, useState } from "react";
import { createListener, type HeardTurn } from "@/lib/voice/listen";
import { browserTTS } from "@/lib/tts/browser";
import { sarvamTTS } from "@/lib/tts/sarvam";

type Msg = { role: "user" | "assistant"; text: string };
type CallOutcome = { outcome: string; promised_date: string | null; promised_amount: number | null; sentiment: string; summary: string; callback: boolean };
type BorrowerOption = { id: string; name: string; scenario: string; phoneLast4: string; language: string };

export default function Chat({ borrowers }: { borrowers: BorrowerOption[] }) {
  const [borrowerId, setBorrowerId] = useState(borrowers[0].id);
  const [history, setHistory] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [status, setStatus] = useState({ verified: false, locked: false, ended: false });
  const [policy, setPolicy] = useState<string[] | null>(null); // call-policy result for this call (demo: shown only)
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [voice, setVoice] = useState<"off" | "listening" | "thinking" | "speaking">("off");
  const [bargeIn, setBargeIn] = useState(false);
  const [ttsVendor, setTtsVendor] = useState<"browser" | "sarvam">("browser"); // Sarvam spends paid credits, so off by default
  const [lastTimings, setLastTimings] = useState("");
  const [outcome, setOutcome] = useState<CallOutcome | null>(null);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [feedbackSent, setFeedbackSent] = useState(false);
  const conversationIdRef = useRef<string | null>(null); // DB id of the current call
  const sigRef = useRef<string | null>(null); // server signature of the history, sent back each turn
  const stopRef = useRef<AbortController | null>(null);
  const historyRef = useRef<Msg[]>([]);
  useEffect(() => { historyRef.current = history; }, [history]); // the voice loop reads the latest history
  const b = borrowers.find((x) => x.id === borrowerId)!;

  // Voice loop: listen → /api/turn → show transcript + reply → listen again, until stopped.
  async function startVoice() {
    setError("");
    const tts = ttsVendor === "sarvam" ? sarvamTTS() : browserTTS();
    let listener: Awaited<ReturnType<typeof createListener>>;
    try {
      // Only fires while the mic is on during agent speech, i.e. when barge-in is allowed.
      listener = await createListener(() => tts.stop()); // asks for the mic and loads the ~2 MB speech model
    } catch (e) {
      console.error(e);
      setError("Couldn't start the microphone. Allow mic access in the address bar and try again.");
      return;
    }
    const stop = new AbortController();
    stopRef.current = stop;
    stop.signal.addEventListener("abort", () => tts.stop());
    try {
      // Say the agent's latest line first (e.g. the greeting from Start call), then take turns.
      // Barge-in on: the mic listens while the agent talks, and your voice stops its voice.
      // Off (default): mic paused while the agent talks, because on speakers it hears itself (browser voices bypass echo cancellation).
      let pending: Promise<HeardTurn | null> | null = null;
      const speak = async (text: string) => {
        if (bargeIn) pending = listener.nextTurn(stop.signal);
        setVoice("speaking");
        return tts.speak(text); // returns early if interrupted
      };
      const last = historyRef.current.at(-1);
      if (last?.role === "assistant") await speak(last.text);
      while (!stop.signal.aborted) {
        setVoice("listening");
        const heard = await (pending ?? listener.nextTurn(stop.signal));
        pending = null;
        if (!heard) continue; // nobody spoke, or stopped
        setVoice("thinking");
        const form = new FormData();
        form.append("audio", heard.audio, "turn.wav");
        form.append("borrowerId", borrowerId);
        form.append("history", JSON.stringify(historyRef.current));
        if (conversationIdRef.current) form.append("conversationId", conversationIdRef.current);
        if (sigRef.current) form.append("sig", sigRef.current);
        const t0 = performance.now();
        const res = await fetch("/api/turn", { method: "POST", body: form });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? "Request failed");
        if (!data.transcript) continue; // silence/noise: listen again
        if (data.conversationId) conversationIdRef.current = data.conversationId;
        sigRef.current = data.sig;
        const total = Math.round(performance.now() - t0);
        const net = total - data.timings.sttMs - data.timings.llmMs;
        const hops = `silence wait ${heard.vadWaitMs} ms · network ${net} ms · STT ${data.timings.sttMs} ms · LLM ${data.timings.llmMs} ms`;
        setLastTimings(hops);
        const next: Msg[] = [...historyRef.current, { role: "user", text: data.transcript }, { role: "assistant", text: data.reply }];
        historyRef.current = next; // the next turn must see this one even before React re-renders
        setHistory(next);
        setStatus({ verified: data.verified, locked: data.locked, ended: !!data.ended });
        if (stop.signal.aborted) break;
        const { startMs } = await speak(data.reply);
        const felt = heard.vadWaitMs + total + startMs; // from when you stopped talking to the first sound
        setLastTimings(`${hops} · TTS start ${startMs} ms → you waited ≈ ${felt} ms (target < 1000)`);
        if (data.locked || data.ended) break;
      }
    } catch (e) {
      setError(String((e as Error).message));
    } finally {
      listener.close(); // releases the mic
      stopRef.current = null;
      setVoice("off");
    }
  }

  function stopVoice() {
    stopRef.current?.abort();
  }

  async function send(next: Msg[]) {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ borrowerId, history: next, conversationId: next.length ? conversationIdRef.current : null, sig: sigRef.current }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Request failed");
      if (data.conversationId) conversationIdRef.current = data.conversationId;
      sigRef.current = data.sig;
      setHistory([...next, { role: "assistant", text: data.reply }]);
      setStatus({ verified: data.verified, locked: data.locked, ended: !!data.ended });
      if (!next.length) setPolicy(data.policy ?? null);
    } catch (e) {
      setHistory(next);
      setError(String((e as Error).message));
    } finally {
      setBusy(false);
    }
  }

  async function endCall() {
    if (!conversationIdRef.current) return setError("This call wasn't saved, so there's no outcome to extract.");
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/end", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId: conversationIdRef.current }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Request failed");
      setOutcome(data);
    } catch (e) {
      setError(String((e as Error).message));
    } finally {
      setBusy(false);
    }
  }

  async function sendFeedback(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const res = await fetch("/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ conversationId: conversationIdRef.current, rating, comment }),
    });
    if (res.ok) setFeedbackSent(true);
    else setError((await res.json().catch(() => null))?.error ?? "Couldn't save feedback.");
  }

  function startCall() {
    setOutcome(null);
    setRating(0);
    setComment("");
    setFeedbackSent(false);
    setStatus({ verified: false, locked: false, ended: false });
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
      <p className="text-xs text-zinc-500">Demo with fictional borrowers: don&apos;t enter real personal details. Test calls are stored and deleted after 180 days. <a href="/privacy" className="underline">Privacy notice</a></p>

      <section className="flex flex-col gap-2 rounded border p-3 text-sm">
        <label htmlFor="borrower" className="font-medium">Test borrower (you play this person)</label>
        <select
          id="borrower"
          value={borrowerId}
          disabled={voice !== "off"}
          onChange={(e) => { setBorrowerId(e.target.value); setHistory([]); setOutcome(null); conversationIdRef.current = null; sigRef.current = null; setError(""); }}
          className="rounded border px-2 py-1"
        >
          {borrowers.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
        <p><span className="font-medium">Scenario:</span> {b.scenario}</p>
        <p><span className="font-medium">Phone last 4 (the right answer):</span> {b.phoneLast4} · {b.language}</p>
        <p>
          <span className="font-medium">Identity:</span>{" "}
          {status.ended ? "📵 call ended by agent (abusive language after a warning)" : status.locked ? "🔒 locked (3 wrong tries)" : status.verified ? "✅ verified — agent now sees loan details" : "⏳ not verified — agent knows only the name"}
        </p>
        {policy && (
          <p role="status">
            <span className="font-medium">Call policy (demo mode, not enforced):</span>{" "}
            {policy.length ? `⚠️ a real call would be blocked now: ${policy.join("; ")}` : "✅ a real call would be allowed now"}
          </p>
        )}
        <button onClick={startCall} disabled={busy || voice !== "off"} className="self-start rounded bg-black px-3 py-1.5 text-white disabled:opacity-50">
          {history.length ? "Restart call" : "Start call"}
        </button>
        <button onClick={endCall} disabled={!history.length || busy || voice !== "off" || !!outcome} className="self-start rounded border px-3 py-1.5 disabled:opacity-50">
          End call &amp; get outcome
        </button>
        <div className="flex items-center gap-3">
          <button
            onClick={voice === "off" ? startVoice : stopVoice}
            disabled={!history.length || busy || status.locked || status.ended || !!outcome}
            className="rounded bg-blue-600 px-3 py-1.5 text-white disabled:opacity-50"
          >
            {voice === "off" ? "🎤 Talk" : "⏹ Stop talking"}
          </button>
          <label className="flex items-center gap-1">
            <input type="checkbox" checked={bargeIn} onChange={(e) => setBargeIn(e.target.checked)} disabled={voice !== "off"} />
            Allow interrupting (use headphones)
          </label>
          <label className="flex items-center gap-1">
            Voice
            <select value={ttsVendor} onChange={(e) => setTtsVendor(e.target.value as "browser" | "sarvam")} disabled={voice !== "off"} className="rounded border px-1">
              <option value="browser">Browser (free)</option>
              <option value="sarvam">Sarvam (uses credits)</option>
            </select>
          </label>
          <span aria-live="polite">
            {voice === "listening" ? "Listening… pause to finish your turn" : voice === "thinking" ? "Thinking…" : voice === "speaking" ? "Agent speaking…" : ""}
          </span>
        </div>
        {lastTimings && <p className="text-xs text-zinc-500">Last turn: {lastTimings}</p>}
      </section>

      <ol className="flex flex-1 flex-col gap-2" aria-live="polite">
        {history.map((m, i) => (
          <li key={i} className={`max-w-[85%] rounded px-3 py-2 ${m.role === "user" ? "self-end bg-blue-600 text-white" : "self-start bg-zinc-100 text-black"}`}>
            {m.text}
          </li>
        ))}
        {busy && <li className="self-start text-sm text-zinc-500">Agent is typing…</li>}
      </ol>

      {outcome && (
        <section aria-live="polite" className="rounded border border-green-600 p-3 text-sm">
          <h2 className="font-semibold">Call outcome (saved)</h2>
          <p><span className="font-medium">Outcome:</span> {outcome.outcome}</p>
          {outcome.promised_date && <p><span className="font-medium">Promised date:</span> {outcome.promised_date}</p>}
          {outcome.promised_amount && <p><span className="font-medium">Promised amount:</span> ₹{outcome.promised_amount.toLocaleString("en-IN")}</p>}
          <p><span className="font-medium">Sentiment:</span> {outcome.sentiment}</p>
          <p><span className="font-medium">Summary:</span> {outcome.summary}</p>
          {outcome.callback && <p>📞 Callback task created for a human agent.</p>}
        </section>
      )}

      {outcome && (feedbackSent ? (
        <p role="status" className="text-sm">Thanks for the feedback! Press Restart call to try another scenario.</p>
      ) : (
        <form onSubmit={sendFeedback} className="flex flex-col gap-2 rounded border p-3 text-sm">
          <fieldset className="flex items-center gap-2">
            <legend className="mb-1 font-semibold">How did the agent do? (1 = poor, 5 = great)</legend>
            {[1, 2, 3, 4, 5].map((n) => (
              <label key={n} className={`cursor-pointer rounded border px-3 py-1 has-[:focus-visible]:ring-2 ${rating === n ? "bg-black text-white" : ""}`}>
                <input type="radio" name="rating" value={n} checked={rating === n} onChange={() => setRating(n)} className="sr-only" />
                {n}
              </label>
            ))}
          </fieldset>
          <label htmlFor="comment" className="font-medium">What felt off or went well? (optional)</label>
          <textarea id="comment" value={comment} onChange={(e) => setComment(e.target.value)} maxLength={1000} rows={3} className="rounded border px-2 py-1" />
          <button type="submit" disabled={!rating} className="self-start rounded bg-black px-3 py-1.5 text-white disabled:opacity-50">Send feedback</button>
        </form>
      ))}

      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}

      <form onSubmit={onSubmit} className="flex gap-2">
        <label htmlFor="msg" className="sr-only">Your reply</label>
        <input
          id="msg"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={!history.length || busy || voice !== "off" || !!outcome}
          placeholder={history.length ? "Type your reply…" : "Press Start call first"}
          maxLength={1000}
          className="flex-1 rounded border px-3 py-2"
        />
        <button type="submit" disabled={!history.length || busy || !!outcome} className="rounded bg-black px-4 py-2 text-white disabled:opacity-50">Send</button>
      </form>
    </main>
  );
}
