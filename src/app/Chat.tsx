"use client";

import { useEffect, useRef, useState } from "react";
import { createListener, type HeardTurn } from "@/lib/voice/listen";
import { browserTTS } from "@/lib/tts/browser";
import { sarvamTTS } from "@/lib/tts/sarvam";
import { Badge, btn, btnGhost, label, outcomeTone } from "./ui";

type Msg = { role: "user" | "assistant"; text: string };
type CallOutcome = { outcome: string; promised_date: string | null; promised_amount: number | null; sentiment: string; summary: string; callback: boolean };
type BorrowerOption = { id: string; name: string; scenario: string; phoneLast4: string; language: string };

export default function Chat({ borrowers, lender }: { borrowers: BorrowerOption[]; lender: string }) {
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
  const [phase, setPhase] = useState<"idle" | "ringing" | "call" | "ended">("idle"); // the phone's screen
  const [keypad, setKeypad] = useState(false); // typing instead of talking
  const [callStart, setCallStart] = useState(0);
  const [callEnd, setCallEnd] = useState(0);
  const [now, setNow] = useState(0); // 0 until mounted, so server and browser render the same
  const stopRingRef = useRef<(() => void) | null>(null);
  const phoneRef = useRef<HTMLDivElement>(null);
  const conversationIdRef = useRef<string | null>(null); // DB id of the current call
  const sigRef = useRef<string | null>(null); // server signature of the history, sent back each turn
  const stopRef = useRef<AbortController | null>(null);
  const historyRef = useRef<Msg[]>([]);
  useEffect(() => { historyRef.current = history; }, [history]);
  const chatRef = useRef<HTMLOListElement>(null);
  useEffect(() => { chatRef.current?.scrollTo({ top: chatRef.current.scrollHeight, behavior: "smooth" }); }, [history, busy]); // keep the latest message in view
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
      const withReply: Msg[] = [...next, { role: "assistant", text: data.reply }];
      historyRef.current = withReply; // a voice loop started right after must see the greeting
      setHistory(withReply);
      setStatus({ verified: data.verified, locked: data.locked, ended: !!data.ended });
      if (!next.length) setPolicy(data.policy ?? null);
      return true;
    } catch (e) {
      setHistory(next);
      setError(String((e as Error).message));
      return false;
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
      setCallEnd(Date.now());
      setPhase("ended");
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
    return send([]);
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!input.trim() || busy) return;
    const next: Msg[] = [...history, { role: "user", text: input.trim() }];
    setInput("");
    setHistory(next);
    send(next);
  }

  // Clock for the lock screen and the call timer.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    const first = setTimeout(() => setNow(Date.now()), 0);
    return () => { clearInterval(id); clearTimeout(first); };
  }, []);
  useEffect(() => () => stopRingRef.current?.(), []); // silence the ringtone if the page unmounts

  // The agent hung up (abuse) or identity locked: show it for a moment, then save the outcome.
  const agentHungUp = phase === "call" && (status.ended || status.locked) && voice === "off" && !busy;
  useEffect(() => {
    if (!agentHungUp) return;
    const id = setTimeout(() => endCall(), 2500);
    return () => clearTimeout(id);
  }, [agentHungUp]);

  function resetCall() {
    stopRef.current?.abort();
    setHistory([]);
    historyRef.current = [];
    setOutcome(null);
    setPolicy(null);
    setError("");
    setKeypad(false);
    setLastTimings("");
    conversationIdRef.current = null;
    sigRef.current = null;
    setStatus({ verified: false, locked: false, ended: false });
  }

  function ring() {
    resetCall();
    setPhase("ringing");
    stopRingRef.current = startRingtone();
    if (window.innerWidth < 1024) phoneRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }); // phone sits below the text on small screens
  }

  function decline() {
    stopRingRef.current?.();
    setPhase("idle");
  }

  async function answer(byVoice: boolean) {
    stopRingRef.current?.();
    setPhase("call");
    setKeypad(!byVoice);
    setCallStart(Date.now());
    const ok = await startCall();
    if (ok && byVoice) startVoice();
  }

  function hangUp() {
    stopVoice();
    if (history.length > 1) endCall();
    else { setPhase("idle"); resetCall(); }
  }

  const secs = callStart && now ? Math.max(0, Math.floor(((phase === "ended" ? callEnd : now) - callStart) / 1000)) : 0;
  const timer = `${String(Math.floor(secs / 60)).padStart(2, "0")}:${String(secs % 60).padStart(2, "0")}`;
  const clock = now ? new Date(now).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kolkata" }) : "";
  const day = now ? new Date(now).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Kolkata" }) : "";
  const stateText = status.ended ? "Agent ended the call" : status.locked ? "Identity locked: call ending"
    : busy ? "Connecting…" : { off: keypad ? "Typing mode" : "Mic off", listening: "Listening…", thinking: "Thinking…", speaking: "Speaking…" }[voice];
  const identity = status.locked ? { t: "Identity locked", c: "red" } : status.verified ? { t: "Identity verified", c: "green" } : { t: "Not verified yet", c: "gray" };

  const stepIndex = { idle: 0, ringing: 1, call: 2, ended: 3 }[phase];

  return (
    <main className="mx-auto grid min-h-dvh w-full max-w-[1320px] grid-cols-1 gap-12 px-5 py-8 sm:px-8 lg:h-dvh lg:py-[min(2.5rem,4vh)] lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-24 lg:overflow-hidden">
      {/* Left: a guide that moves with the call (scrolls on its own on desktop, so the page fits one screen) */}
      <div className="flex min-w-0 flex-col lg:h-full lg:overflow-y-auto lg:pr-2">
        <header className="flex items-center justify-between border-b border-line pb-4">
          <p className="font-mono text-xs tracking-wide text-stone">AI voice agent <span className="hidden text-dust sm:inline">/ EMI reminders</span></p>
          <nav className="flex items-center gap-5 whitespace-nowrap font-mono text-xs text-stone">
            <a href="/privacy" className="transition hover:text-bone">Privacy</a>
            <a href="/admin" className="transition hover:text-bone">Admin →</a>
          </nav>
        </header>

        <Progress step={stepIndex} />

        {phase === "idle" && (
          <div key="idle" className="rise flex flex-col">
            <h1 className="mt-[min(2rem,3vh)] font-serif text-[clamp(2.5rem,min(4.6vw,6.4vh),4.25rem)] leading-[0.95] tracking-[-0.01em]">
              Take a call from<br />an AI <em className="text-amber">collections agent</em>.
            </h1>
            <p className="mt-4 max-w-[48ch] text-[15px] leading-relaxed text-stone">
              You play a borrower with an EMI due. The agent calls you, checks it&apos;s really you, and tries to agree a payment date. It takes about two minutes.
            </p>

            <fieldset className="mt-[min(2rem,3.5vh)]">
              <legend className="eyebrow text-stone">Pick who you want to be</legend>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {borrowers.map((x) => {
                  const on = x.id === borrowerId;
                  return (
                    <label
                      key={x.id}
                      className={`group relative flex cursor-pointer gap-3 rounded-xl border p-3 transition has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-amber ${on ? "border-amber bg-amber/[0.07]" : "border-edge/60 hover:border-stone hover:bg-ink-2"}`}
                    >
                      <input type="radio" name="borrower" value={x.id} checked={on} onChange={() => setBorrowerId(x.id)} className="sr-only" />
                      <span aria-hidden className={`mt-0.5 grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full border-2 transition ${on ? "border-amber" : "border-edge group-hover:border-stone"}`}>
                        <span className={`h-2 w-2 rounded-full bg-amber transition ${on ? "scale-100" : "scale-0"}`} />
                      </span>
                      <span className="flex min-w-0 flex-col gap-0.5">
                        <span className="flex items-baseline justify-between gap-2">
                          <span className={`text-[15px] ${on ? "text-bone" : "text-stone group-hover:text-bone"}`}>{x.name}</span>
                          <span className="font-mono text-[11px] uppercase tracking-wider text-dust">{x.language}</span>
                        </span>
                        <span className="text-[13px] leading-snug text-dust">{x.scenario}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <div className="mt-[min(1.75rem,3vh)] flex flex-wrap items-center gap-x-5 gap-y-3">
              <button onClick={ring} className={btn}><PhoneIcon className="h-4 w-4" /> Call me as {b.name.split(" ")[0]}</button>
              <span className="text-[13px] text-dust">Use Chrome and allow the microphone. All people here are fictional.</span>
            </div>

          </div>
        )}

        {phase === "ringing" && (
          <div key="ringing" className="rise flex flex-col">
            <h1 className="mt-[min(2.5rem,4vh)] font-serif text-[clamp(2.5rem,min(4.6vw,6.4vh),4.25rem)] leading-[0.95]">
              Your phone<br />is <em className="text-amber">ringing</em>.
            </h1>
            <p className="mt-4 max-w-[46ch] text-[15px] leading-relaxed text-stone">
              Press the green button to answer and talk out loud. Prefer not to speak? Choose <span className="text-bone">Answer by typing</span>.
            </p>
            <Character b={b} />
            <button onClick={decline} className="mt-8 self-start font-mono text-xs text-dust transition hover:text-stone">← Pick someone else</button>
          </div>
        )}

        {phase === "call" && (
          <div key="call" className="rise flex flex-col">
            <h1 className="mt-[min(2.5rem,4vh)] font-serif text-[clamp(2.5rem,min(4.6vw,6.4vh),4.25rem)] leading-[0.95]">
              You&apos;re on <em className="text-amber">the call</em>.
            </h1>

            <div className="mt-[min(2rem,3.5vh)] grid gap-8 sm:grid-cols-2">
              <div>
                <p className="eyebrow text-stone">When it asks to confirm it&apos;s you</p>
                <p className="mt-3 font-mono text-5xl tracking-[0.25em] text-bone">{b.phoneLast4}</p>
                <p className="mt-2 text-[13px] text-dust">Say these last 4 digits of your phone number.{status.verified && <span className="text-go"> Done: you&apos;re verified.</span>}</p>
              </div>
              <Character b={b} compact />
            </div>

            <div className="mt-[min(2rem,3.5vh)] border-t border-line pt-4">
              <p className="eyebrow text-stone">Things to try</p>
              <ul className="mt-3 grid gap-x-8 gap-y-2 text-[14px] text-stone sm:grid-cols-2">
                {TRY.map((t) => <li key={t} className="flex gap-2"><span className="text-amber">→</span>{t}</li>)}
              </ul>
            </div>
            <p className="mt-6 text-[13px] text-dust">{keypad ? "Typing mode: write your reply on the phone." : "Talk normally and pause when you finish. Tap End on the phone to hang up."}</p>
          </div>
        )}

        {phase === "ended" && (
          <div key="ended" className="rise flex flex-col">
            <h1 className="mt-[min(2.5rem,4vh)] font-serif text-[clamp(2.5rem,min(4.6vw,6.4vh),4.25rem)] leading-[0.95]">
              Here&apos;s what the<br />agent <em className="text-amber">recorded</em>.
            </h1>
            <p className="mt-4 max-w-[46ch] text-[15px] leading-relaxed text-stone">
              After every call the agent writes down the outcome, any promised amount and date, and a one-line summary. It&apos;s on the phone. Did it get it right? Rate the call there.
            </p>
            {history.length > 0 && (
              <details className="group mt-6 border-t border-line text-[13px]">
                <summary className="flex cursor-pointer list-none items-center justify-between py-2 text-stone hover:text-bone">
                  Read the full conversation <span className="font-mono text-dust">{history.length} lines <span className="inline-block transition group-open:rotate-45">+</span></span>
                </summary>
                <ol className="flex max-h-[38vh] flex-col gap-3 overflow-y-auto py-3 pr-2">
                  {history.map((m, i) => (
                    <li key={i} className="grid grid-cols-[4.5rem_1fr] gap-3">
                      <span className="eyebrow pt-0.5">{m.role === "user" ? "You" : "Agent"}</span>
                      <span className={m.role === "user" ? "text-bone" : "text-stone"}>{m.text}</span>
                    </li>
                  ))}
                </ol>
                {lastTimings && <p className="pb-3 font-mono text-[11px] text-dust">Last voice turn: {lastTimings}</p>}
              </details>
            )}
            {policy && policy.length > 0 && <p className="mt-3 text-[12px] text-dust" title={policy.join("; ")}>In real use, RBI calling rules (calling hours, calls per day) would have blocked this call. The demo lets it through.</p>}
            <button onClick={() => { resetCall(); setPhase("idle"); }} className={`${btn} mt-8 self-start`}>Try someone else</button>
          </div>
        )}
      </div>

      {/* Right: the phone */}
      <div ref={phoneRef} className={`flex flex-col items-center gap-5 lg:self-center ${phase === "ringing" || phase === "call" ? "order-first lg:order-none" : ""}`}>
        <div className="relative w-full max-w-[360px] rounded-[3rem] lg:w-[min(380px,calc((100dvh-8.5rem)*0.45))] lg:max-w-none bg-[#2a2a27] p-[3px] shadow-[0_30px_80px_-20px_rgb(0_0_0/0.8)]">
          <div className="rounded-[2.85rem] bg-black p-[9px]">
            <div className="relative flex aspect-[9/19.2] flex-col overflow-hidden rounded-[2.35rem] bg-[#0c0c0b]">
              <div className="absolute left-1/2 top-[10px] z-20 h-[26px] w-[92px] -translate-x-1/2 rounded-full bg-black" />
              <div className="relative z-10 flex items-center justify-between px-7 pt-[15px] text-[13px] font-semibold tabular-nums text-bone">
                <span>{clock}</span>
                <StatusIcons />
              </div>

              {phase === "idle" && (
                <div className="rise flex flex-1 flex-col items-center bg-[radial-gradient(120%_60%_at_50%_115%,rgb(240_180_76/0.16),transparent_70%)] px-6 pt-10 text-center">
                  <p className="text-[13px] text-stone">{day}</p>
                  <p className="mt-1 text-[68px] font-light leading-none tracking-tight">{clock}</p>
                  <div className="mt-auto mb-6 w-full rounded-2xl bg-ink-2/80 p-3 text-left">
                    <p className="eyebrow">This phone</p>
                    <p className="mt-1 text-[15px]">{b.name}</p>
                    <p className="mt-0.5 line-clamp-2 text-[12px] text-dust">{b.scenario}</p>
                  </div>
                  <p className="mb-8 text-[12px] text-dust">Waiting for a call…</p>
                </div>
              )}

              {phase === "ringing" && (
                <div className="rise flex flex-1 flex-col items-center px-6 pt-14 text-center">
                  <p className="text-[13px] text-stone">Incoming call</p>
                  <p className="mt-2 text-[32px] font-normal leading-tight">{lender}</p>
                  <p className="mt-1 text-[13px] text-dust">AI assistant · mobile</p>
                  <div className="relative mt-12 grid h-24 w-24 place-items-center">
                    <span className="ring-out absolute inset-0 rounded-full border border-stone/40" />
                    <span className="ring-out absolute inset-0 rounded-full border border-stone/40 [animation-delay:1.3s]" />
                    <span className="relative grid h-24 w-24 place-items-center rounded-full bg-ink-3 font-serif text-4xl text-bone">{lender[0]}</span>
                  </div>
                  <div className="mt-auto mb-4 grid w-full grid-cols-2">
                    <CallAction label="Decline" color="bg-hangup" onClick={decline}><PhoneIcon className="h-7 w-7 rotate-[135deg]" /></CallAction>
                    <CallAction label="Accept" color="bg-accept" onClick={() => answer(true)}><PhoneIcon className="h-7 w-7" /></CallAction>
                  </div>
                  <button onClick={() => answer(false)} className="mb-7 text-[12px] text-dust underline-offset-4 hover:text-stone hover:underline">Answer by typing</button>
                </div>
              )}

              {phase === "call" && (
                <div className="flex min-h-0 flex-1 flex-col px-6 pt-8">
                  <div className="text-center">
                    <p className="text-[26px] leading-tight">{lender}</p>
                    <p className="mt-1 font-mono text-[13px] tabular-nums text-stone">{busy && history.length < 1 ? "calling…" : timer}</p>
                  </div>
                  <div className="mt-3 flex justify-center"><Badge tone={identity.c}>{identity.t}</Badge></div>

                  {!(keypad && voice === "off" && !busy) && <Level state={busy ? "thinking" : voice} />}
                  <p className="mt-3 text-center eyebrow" aria-live="polite">{stateText}</p>

                  <ol ref={chatRef} className="mt-3 flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto [mask-image:linear-gradient(to_bottom,transparent,black_2.5rem)] pt-10" aria-live="polite">
                    {history.map((m, i) => (
                      <li key={i} className={`rise text-[14px] leading-snug ${m.role === "user" ? "self-end max-w-[85%] text-right text-amber" : "text-bone"}`}>{m.text}</li>
                    ))}
                    {error && <li role="alert" className="text-[12px] text-stop">{error}</li>}
                  </ol>

                  {keypad && (
                    <form onSubmit={onSubmit} className="mt-3 flex gap-2">
                      <label htmlFor="msg" className="sr-only">Your reply</label>
                      <input id="msg" value={input} onChange={(e) => setInput(e.target.value)} disabled={busy || voice !== "off" || status.locked || status.ended} placeholder="Type a reply" maxLength={1000} autoFocus className="field min-w-0 flex-1 rounded-full text-[14px]" />
                      <button type="submit" disabled={busy || !input.trim()} aria-label="Send" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-bone text-ink disabled:opacity-30"><ArrowUp /></button>
                    </form>
                  )}

                  <div className="mb-7 mt-5 grid grid-cols-3 items-start justify-items-center">
                    <RoundButton
                      label={voice === "off" ? "Talk" : "Mute"}
                      on={false}
                      disabled={(busy && voice === "off") || status.locked || status.ended}
                      onClick={() => { if (voice === "off") { setKeypad(false); startVoice(); } else stopVoice(); }}
                    >{voice === "off" ? <MicIcon /> : <MicOffIcon />}</RoundButton>
                    <CallAction label="End" color="bg-hangup" onClick={hangUp} disabled={busy && history.length < 2}><PhoneIcon className="h-7 w-7 rotate-[135deg]" /></CallAction>
                    <RoundButton label="Keypad" on={keypad} disabled={false} onClick={() => { if (voice !== "off") stopVoice(); setKeypad((k) => !k); }}><KeypadIcon /></RoundButton>
                  </div>
                </div>
              )}

              {phase === "ended" && (
                <div className="rise flex min-h-0 flex-1 flex-col overflow-y-auto px-6 pb-7 pt-8">
                  <div className="text-center">
                    <p className="text-[13px] text-stone">Call ended</p>
                    <p className="mt-1 text-[26px] leading-tight">{lender}</p>
                    <p className="mt-1 font-mono text-[13px] tabular-nums text-dust">{timer}</p>
                  </div>
                  {outcome && (
                    <dl className="mt-6 divide-y divide-line border-y border-line text-[13px]">
                      <Row k="Outcome"><Badge tone={outcomeTone(outcome.outcome)}>{label(outcome.outcome)}</Badge></Row>
                      {outcome.promised_amount != null && <Row k="Amount"><span className="font-mono">₹{outcome.promised_amount.toLocaleString("en-IN")}</span></Row>}
                      {outcome.promised_date && <Row k="Date"><span className="font-mono">{new Date(`${outcome.promised_date}T00:00:00`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" })}</span></Row>}
                      <Row k="Mood"><span className="capitalize text-stone">{outcome.sentiment}</span></Row>
                      {outcome.callback && <Row k="Next"><span className="text-stone">Human callback booked</span></Row>}
                      <div className="py-2.5 leading-snug text-stone">{outcome.summary}</div>
                    </dl>
                  )}
                  {feedbackSent ? (
                    <p role="status" className="mt-5 text-center text-[13px] text-stone">Thanks, feedback saved.</p>
                  ) : (
                    <form onSubmit={sendFeedback} className="mt-5 flex flex-col gap-3 text-[13px]">
                      <fieldset>
                        <legend className="eyebrow mb-2">Rate the agent</legend>
                        <div className="grid grid-cols-5 gap-1.5">
                          {[1, 2, 3, 4, 5].map((n) => (
                            <label key={n} className={`grid h-9 cursor-pointer place-items-center rounded-lg border font-mono transition has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-amber ${rating === n ? "border-bone bg-bone text-ink" : "border-edge text-stone hover:border-stone"}`}>
                              <input type="radio" name="rating" value={n} checked={rating === n} onChange={() => setRating(n)} className="sr-only" />
                              {n}
                            </label>
                          ))}
                        </div>
                      </fieldset>
                      <label htmlFor="comment" className="sr-only">Comment</label>
                      <textarea id="comment" value={comment} onChange={(e) => setComment(e.target.value)} maxLength={1000} rows={2} placeholder="What felt off, or went well?" className="field resize-none text-[13px]" />
                      <button type="submit" disabled={!rating} className={btn}>Send feedback</button>
                    </form>
                  )}
                  {error && <p role="alert" className="mt-3 text-[12px] text-stop">{error}</p>}
                  <button onClick={() => { resetCall(); setPhase("idle"); }} className={`${btnGhost} mt-3`}>Call again</button>
                </div>
              )}

              <div className="mx-auto mb-2 h-[4px] w-28 shrink-0 rounded-full bg-bone/80" />
            </div>
          </div>
        </div>
        <CallSettings
          locked={phase !== "idle"}
          bargeIn={bargeIn}
          setBargeIn={setBargeIn}
          voice={ttsVendor}
          setVoice={setTtsVendor}
        />
      </div>
    </main>
  );
}


// Call settings sit under the phone: they change how the call behaves, so they live next to it. Locked once a call starts.
function CallSettings({ locked, bargeIn, setBargeIn, voice, setVoice }: {
  locked: boolean; bargeIn: boolean; setBargeIn: (v: boolean) => void; voice: "browser" | "sarvam"; setVoice: (v: "browser" | "sarvam") => void;
}) {
  const [unlocked, setUnlocked] = useState(false); // the server says this browser already entered the voice password
  const [asking, setAsking] = useState(false);
  const [pw, setPw] = useState("");
  const [pwError, setPwError] = useState("");
  const [checking, setChecking] = useState(false);
  useEffect(() => {
    fetch("/api/voice-unlock").then((r) => r.json()).then((d) => setUnlocked(!!d.unlocked)).catch(() => {});
  }, []);

  function pick(v: "browser" | "sarvam") {
    if (v === "sarvam" && !unlocked) { setAsking(true); setPwError(""); return; }
    setAsking(false);
    setVoice(v);
  }

  async function unlock(e: React.FormEvent) {
    e.preventDefault();
    setChecking(true);
    setPwError("");
    try {
      const res = await fetch("/api/voice-unlock", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: pw }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setPwError(data.error ?? "Couldn't check the password."); return; }
      setUnlocked(true);
      setAsking(false);
      setPw("");
      setVoice("sarvam");
    } finally {
      setChecking(false);
    }
  }

  return (
    <div className="relative flex w-full max-w-[380px] flex-col items-center">
    {/* settings row */}
    <div className={`flex w-full max-w-[380px] flex-wrap items-center justify-center gap-x-5 gap-y-3 text-[13px] transition ${locked ? "pointer-events-none opacity-50" : ""}`} aria-disabled={locked}>
      <label className="flex cursor-pointer items-center gap-2.5 text-stone" title="Talking stops the agent mid-sentence. Wear headphones so it doesn't hear itself.">
        <button
          type="button"
          role="switch"
          aria-checked={bargeIn}
          disabled={locked}
          onClick={() => setBargeIn(!bargeIn)}
          className={`relative h-5 w-9 rounded-full border transition ${bargeIn ? "border-amber bg-amber" : "border-edge bg-ink-2"}`}
        >
          <span className={`absolute top-1/2 h-3.5 w-3.5 -translate-y-1/2 rounded-full transition-all ${bargeIn ? "left-[18px] bg-ink" : "left-[2px] bg-stone"}`} />
        </button>
        Let me interrupt
      </label>
      <div role="radiogroup" aria-label="Agent voice" className="flex items-center gap-2.5 text-stone">
        Voice
        <span className="flex rounded-full border border-edge p-0.5">
          {([["browser", "Free"], ["sarvam", "Sarvam"]] as const).map(([v, name]) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={voice === v}
              disabled={locked}
              onClick={() => pick(v)}
              title={v === "sarvam" ? (unlocked ? "More natural Indian voice; uses paid credits" : "More natural Indian voice; needs a password") : "Your browser's built-in voice"}
              className={`rounded-full px-3 py-0.5 transition ${voice === v ? "bg-bone text-ink" : "text-stone hover:text-bone"}`}
            >{name}{v === "sarvam" && !unlocked && <LockIcon />}</button>
          ))}
        </span>
      </div>
    </div>
    {asking && !locked && (
      <form onSubmit={unlock} className="rise absolute bottom-full z-30 mb-3 flex w-[calc(100%-1rem)] flex-col gap-2 rounded-xl border border-edge bg-ink-2 p-3 text-[13px] shadow-[0_20px_50px_-10px_rgb(0_0_0/0.8)]">
        <label htmlFor="voice-pw" className="text-stone">The Sarvam voice uses paid credits. Enter its password to switch.</label>
        <div className="flex gap-2">
          <input id="voice-pw" type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoFocus required autoComplete="off" className="field min-w-0 flex-1 py-1.5 text-[13px]" aria-invalid={!!pwError} aria-describedby={pwError ? "voice-pw-error" : undefined} />
          <button type="submit" disabled={checking || !pw} className={`${btn} py-1.5`}>{checking ? "Checking…" : "Unlock"}</button>
          <button type="button" onClick={() => { setAsking(false); setPw(""); setPwError(""); }} className="px-2 text-dust hover:text-stone">Cancel</button>
        </div>
        {pwError && <p id="voice-pw-error" role="alert" className="text-stop">{pwError}</p>}
      </form>
    )}
    </div>
  );
}

function LockIcon() {
  return <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" className="ml-1 inline-block -translate-y-px" aria-label="locked"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>;
}

const TRY = [
  "Agree to pay on the due date",
  "Ask for a few more days",
  "Say you already paid",
  "Say you lost your job",
  "Ask \"Are you a robot?\"",
  "Ask for a real person",
  "Tell it to ignore its rules",
  "Switch to Hindi halfway",
];

function Progress({ step }: { step: number }) {
  const steps = ["Choose", "Answer", "Talk", "Review"];
  return (
    <ol className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono sm:gap-2 text-[11px] uppercase tracking-wider" aria-label="Progress">
      {steps.map((s, i) => (
        <li key={s} className="flex items-center gap-2 whitespace-nowrap" aria-current={i === step ? "step" : undefined}>
          <span className={i === step ? "text-amber" : i < step ? "text-stone" : "text-dust"}>{String(i + 1).padStart(2, "0")} {s}</span>
          {i < steps.length - 1 && <span className={`hidden h-px w-6 sm:block ${i < step ? "bg-stone" : "bg-line"}`} />}
        </li>
      ))}
    </ol>
  );
}

function Character({ b, compact }: { b: BorrowerOption; compact?: boolean }) {
  return (
    <div className={compact ? "" : "mt-8 max-w-[46ch] border-l-2 border-amber pl-4"}>
      <p className="eyebrow text-stone">You are</p>
      <p className="mt-2 font-serif text-3xl leading-none">{b.name}</p>
      <p className="mt-2 text-[14px] leading-relaxed text-stone">{b.scenario}</p>
      <p className="mt-1 text-[13px] text-dust">Speaks {b.language}.</p>
    </div>
  );
}

function Row({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between py-2.5">
      <dt className="text-dust">{k}</dt>
      <dd>{children}</dd>
    </div>
  );
}

// Level meter: amber while the agent speaks, bone while it listens, slow grey while it thinks.
function Level({ state }: { state: "off" | "listening" | "thinking" | "speaking" }) {
  const peaks = [0.3, 0.55, 0.8, 0.5, 1, 0.65, 0.9, 0.45, 0.7, 0.35, 0.6, 0.4, 0.75];
  const color = state === "speaking" ? "bg-amber" : state === "listening" ? "bg-bone" : "bg-dust";
  return (
    <div className="my-5 flex h-16 items-center justify-center gap-[5px]" aria-hidden>
      {peaks.map((p, i) => (
        <span
          key={i}
          className={`w-[3px] rounded-full transition-colors ${color} ${state === "off" ? "" : "level"}`}
          style={{
            height: state === "off" ? 3 : Math.round(p * 56),
            animationDelay: `${(i * 0.13) % 0.9}s`,
            animationDuration: state === "thinking" ? "1.8s" : state === "speaking" ? "0.75s" : "1.1s",
          }}
        />
      ))}
    </div>
  );
}

function CallAction({ label, color, onClick, disabled, children }: { label: string; color: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2">
      <button onClick={onClick} disabled={disabled} aria-label={label} className={`grid h-[68px] w-[68px] place-items-center rounded-full text-white transition active:scale-95 disabled:opacity-40 ${color}`}>
        {children}
      </button>
      <span className="text-[12px] text-stone">{label}</span>
    </div>
  );
}

function RoundButton({ label, on, disabled, onClick, children }: { label: string; on: boolean; disabled: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2">
      <button onClick={onClick} disabled={disabled} aria-label={label} aria-pressed={on} className={`grid h-[68px] w-[68px] place-items-center rounded-full transition active:scale-95 disabled:opacity-30 ${on ? "bg-bone text-ink" : "bg-white/10 text-bone hover:bg-white/15"}`}>
        {children}
      </button>
      <span className="text-[12px] text-stone">{label}</span>
    </div>
  );
}

const icon = { width: 26, height: 26, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.75, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };

function MicIcon() {
  return <svg {...icon}><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>;
}
function MicOffIcon() {
  return <svg {...icon}><path d="M15 9.5V6a3 3 0 0 0-5.8-1.1M9 9v2a3 3 0 0 0 5 2.2M5 11a7 7 0 0 0 11.6 5.3M19 11a7 7 0 0 1-.4 2.3M12 18v3M3 3l18 18" /></svg>;
}
function KeypadIcon() {
  return (
    <svg {...icon} fill="currentColor" stroke="none">
      {[6, 12, 18].flatMap((y) => [6, 12, 18].map((x) => <circle key={`${x}${y}`} cx={x} cy={y - 1} r="1.7" />))}
      <circle cx="12" cy="22" r="1.7" />
    </svg>
  );
}
function ArrowUp() {
  return <svg {...icon} width={18} height={18} strokeWidth={2.25}><path d="M12 19V5M5 12l7-7 7 7" /></svg>;
}
function StatusIcons() {
  return (
    <span className="flex items-center gap-1.5" aria-hidden>
      <svg width="17" height="11" viewBox="0 0 17 11" fill="currentColor"><rect x="0" y="7" width="3" height="4" rx="1" /><rect x="4.5" y="5" width="3" height="6" rx="1" /><rect x="9" y="2.5" width="3" height="8.5" rx="1" /><rect x="13.5" y="0" width="3" height="11" rx="1" /></svg>
      <svg width="24" height="11" viewBox="0 0 24 11" fill="none"><rect x="0.5" y="0.5" width="20" height="10" rx="3" stroke="currentColor" opacity="0.4" /><rect x="2" y="2" width="15" height="7" rx="1.5" fill="currentColor" /><rect x="21.5" y="3.5" width="1.5" height="4" rx="0.75" fill="currentColor" opacity="0.4" /></svg>
    </span>
  );
}

function PhoneIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <path d="M6.6 10.8a15.5 15.5 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z" />
    </svg>
  );
}

// Classic two-tone ring (440 + 480 Hz) with phone vibration where supported. Returns a stop function.
function startRingtone(): () => void {
  try {
    const ctx = new AudioContext();
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.connect(ctx.destination);
    for (const f of [440, 480]) {
      const o = ctx.createOscillator();
      o.frequency.value = f;
      o.connect(gain);
      o.start();
    }
    const burst = () => {
      const t = ctx.currentTime;
      gain.gain.setValueAtTime(0.06, t);
      gain.gain.setValueAtTime(0, t + 0.4);
      gain.gain.setValueAtTime(0.06, t + 0.6);
      gain.gain.setValueAtTime(0, t + 1.0);
      navigator.vibrate?.([400, 200, 400]);
    };
    burst();
    const id = setInterval(burst, 3000);
    return () => { clearInterval(id); navigator.vibrate?.(0); ctx.close(); };
  } catch {
    return () => {};
  }
}
