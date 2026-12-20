"use client";

import { useEffect, useRef, useState } from "react";
import { createListener, type HeardTurn } from "@/lib/voice/listen";
import { browserTTS } from "@/lib/tts/browser";
import { sarvamTTS } from "@/lib/tts/sarvam";
import { CLOSING_GRACE_MS, startLive } from "@/lib/voice/live";
import { abuseEnd, currentLanguage, safeReply } from "@/lib/agent";
import { isAbusive } from "@/lib/conduct";
import type { Borrower } from "@/lib/borrowers";
import { Badge, btn, label, outcomeTone } from "./ui";

type Msg = { role: "user" | "assistant"; text: string };
type CallOutcome = { outcome: string; promised_date: string | null; promised_amount: number | null; sentiment: string; summary: string; callback: boolean };
type BorrowerOption = { id: string; name: string; scenario: string; playAs: string; phoneLast4: string | null; language: string }; // no digits = the visitor plays someone else

export default function Chat({ borrowers, lender }: { borrowers: BorrowerOption[]; lender: string }) {
  const [borrowerId, setBorrowerId] = useState(borrowers[0].id);
  const [history, setHistory] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [status, setStatus] = useState<{ verified: boolean; locked: boolean; ended: boolean; closing?: boolean }>({ verified: false, locked: false, ended: false });
  const [policy, setPolicy] = useState<string[] | null>(null); // call-policy result for this call (demo: shown only)
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [voice, setVoice] = useState<"off" | "listening" | "thinking" | "speaking">("off");
  const [bargeIn, setBargeIn] = useState(false);
  const [hybrid, setHybrid] = useState(false); // after identity is verified, continue on Gemini Live (speech-to-speech)
  const [live, setLive] = useState(false); // the call is on Gemini Live now
  const liveRef = useRef<Awaited<ReturnType<typeof startLive>> | null>(null);
  const liveMutedRef = useRef(false);
  const verifiedRef = useRef(false);
  const [ttsVendor, setTtsVendor] = useState<"browser" | "sarvam">("browser"); // Sarvam spends paid credits, so off by default
  const [voiceUnlocked, setVoiceUnlocked] = useState(false);
  const [voicePw, setVoicePw] = useState("");
  const [voicePwError, setVoicePwError] = useState("");
  const [unlocking, setUnlocking] = useState(false);
  const [lastTimings, setLastTimings] = useState("");
  const [outcome, setOutcome] = useState<CallOutcome | null>(null);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [feedbackSent, setFeedbackSent] = useState(false);
  const [phase, setPhase] = useState<"welcome" | "choose" | "prepare" | "ringing" | "call" | "ended">("welcome"); // the phone's screen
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
    if (liveRef.current) { liveMutedRef.current = false; liveRef.current.mute(false); setVoice("listening"); return; }
    if (hybrid && verifiedRef.current) return goLive();
    const tts = ttsVendor === "sarvam" ? sarvamTTS() : browserTTS();
    let listener: Awaited<ReturnType<typeof createListener>>;
    let talking = false; // the caller is mid-sentence
    let closeTimer: ReturnType<typeof setTimeout> | undefined;
    try {
      // Fires when the caller starts to speak: cuts the agent off (barge-in) and keeps a closing call open.
      listener = await createListener(() => { talking = true; clearTimeout(closeTimer); tts.stop(); }); // asks for the mic and loads the ~2 MB speech model
    } catch (e) {
      console.error(e);
      setError("The microphone did not start. Allow the microphone in the address bar. Then try again.");
      return;
    }
    const stop = new AbortController();
    stopRef.current = stop;
    stop.signal.addEventListener("abort", () => tts.stop());
    let switchToLive = false, closing = false;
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
        // The agent said goodbye: end the call unless the caller speaks within the grace time.
        if (closing && !talking) closeTimer = setTimeout(() => { setStatus((s) => ({ ...s, ended: true })); stop.abort(); }, CLOSING_GRACE_MS);
        const heard = await (pending ?? listener.nextTurn(stop.signal));
        clearTimeout(closeTimer);
        talking = false;
        pending = null;
        if (!heard) continue; // nobody spoke, or stopped
        setVoice("thinking");
        const form = new FormData();
        form.append("audio", heard.audio, "turn.wav");
        form.append("borrowerId", borrowerId);
        form.append("history", JSON.stringify(historyRef.current));
        if (conversationIdRef.current) form.append("conversationId", conversationIdRef.current);
        if (sigRef.current) form.append("sig", sigRef.current);
        // eslint-disable-next-line react-hooks/purity -- the voice loop runs after a click, never during render
        const t0 = performance.now();
        const res = await fetch("/api/turn", { method: "POST", body: form });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? "Request failed");
        if (!data.transcript) continue; // silence/noise: listen again
        if (data.conversationId) conversationIdRef.current = data.conversationId;
        sigRef.current = data.sig;
        // eslint-disable-next-line react-hooks/purity -- same as above
        const total = Math.round(performance.now() - t0);
        const net = total - data.timings.sttMs - data.timings.llmMs;
        const hops = `silence wait ${heard.vadWaitMs} ms · network ${net} ms · STT ${data.timings.sttMs} ms · LLM ${data.timings.llmMs} ms`;
        setLastTimings(hops);
        const next: Msg[] = [...historyRef.current, { role: "user", text: data.transcript }, { role: "assistant", text: data.reply }];
        historyRef.current = next; // the next turn must see this one even before React re-renders
        setHistory(next);
        closing = !!data.closing;
        setStatus({ verified: data.verified, locked: data.locked, ended: !!data.ended, closing });
        verifiedRef.current = data.verified;
        if (stop.signal.aborted) break;
        const { startMs } = await speak(data.reply);
        const felt = heard.vadWaitMs + total + startMs; // from when you stopped talking to the first sound
        setLastTimings(`${hops} · TTS start ${startMs} ms → you waited ≈ ${felt} ms (target < 1000)`);
        // Save this turn's browser-side timings for the P50/P90 report; never blocks or breaks the call.
        fetch("/api/latency", { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ conversationId: conversationIdRef.current, vadMs: Math.round(heard.vadWaitMs), netMs: Math.max(0, net), ttsMs: startMs, feltMs: Math.round(felt), ttsVendor }) }).catch(() => {});
        if (data.locked || data.ended) break;
        if (hybrid && data.verified && !closing) { switchToLive = true; break; } // identity confirmed by code: the rest of the call is speech-to-speech
      }
    } catch (e) {
      setError(String((e as Error).message));
    } finally {
      clearTimeout(closeTimer);
      listener.close(); // releases the mic
      stopRef.current = null;
      setVoice("off");
    }
    if (switchToLive) goLive();
  }

  // Hybrid: the server checks the signed history is verified, then gives a one-use Gemini Live token with the prompt locked in.
  async function goLive() {
    setVoice("thinking");
    try {
      const res = await fetch("/api/live-token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ borrowerId, history: historyRef.current, sig: sigRef.current, conversationId: conversationIdRef.current }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Speech-to-speech did not start");
      const who = { ...b, language: currentLanguage(historyRef.current, b.language as Borrower["language"]) } as unknown as Borrower; // the fixed lines only read the language
      const save = (user: string, reply: string, decision: string) =>
        fetch("/api/live-turn", { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ conversationId: conversationIdRef.current, borrowerId, user, reply, decision, grant: data.grant }) }).catch(() => {});
      liveMutedRef.current = false;
      liveRef.current = await startLive(
        { token: data.token, model: data.model, bargeIn, priorAbuses: historyRef.current.filter((m) => m.role === "user" && isAbusive(m.text)).length, safeLine: safeReply(who), abuseEndLine: abuseEnd(who) },
        {
          onState: (s) => setVoice(liveMutedRef.current ? "off" : s),
          onTurn: (user, agent, decision) => {
            const next: Msg[] = [...historyRef.current, ...(user ? [{ role: "user" as const, text: user }] : []), { role: "assistant", text: agent }];
            historyRef.current = next;
            setHistory(next);
            save(user, agent, decision);
          },
          onEnd: (reason, message) => {
            liveRef.current = null;
            setVoice("off");
            if (reason === "error") setError(message ?? "Speech-to-speech stopped.");
            else setStatus((s) => ({ ...s, ended: true }));
          },
        },
      );
      setLive(true);
      setLastTimings("Speech-to-speech (Gemini Live). Replies are held 250 ms so the code guards read them first.");
    } catch (e) {
      setVoice("off");
      setError(String((e as Error).message));
    }
  }

  function stopVoice() {
    stopRef.current?.abort();
    if (liveRef.current) { liveMutedRef.current = true; liveRef.current.mute(true); setVoice("off"); } // keeps the live session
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
      setStatus({ verified: data.verified, locked: data.locked, ended: !!data.ended, closing: !!data.closing });
      verifiedRef.current = data.verified;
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
    if (!conversationIdRef.current) return setError("The call was not saved. There is no result.");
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
    else setError((await res.json().catch(() => null))?.error ?? "The score was not saved.");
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

  // Text (or a muted mic): the agent said goodbye, so end the call unless the caller starts to type.
  const closingQuietly = phase === "call" && !!status.closing && !status.ended && voice === "off" && !busy && !input && !live;
  useEffect(() => {
    if (!closingQuietly) return;
    const id = setTimeout(() => setStatus((s) => ({ ...s, ended: true })), 8000); // longer than voice: the goodbye must be read first
    return () => clearTimeout(id);
  }, [closingQuietly]);

  // The agent hung up (goodbye, abuse) or identity locked: show it for a moment, then save the outcome.
  // Stops after an error, so a failed save is not repeated forever; End still tries again.
  const agentHungUp = phase === "call" && (status.ended || status.locked) && voice === "off" && !busy && !error;
  useEffect(() => {
    if (!agentHungUp) return;
    const id = setTimeout(() => endCall(), 2500);
    return () => clearTimeout(id);
  }, [agentHungUp]);

  function resetCall() {
    stopRef.current?.abort();
    liveRef.current?.stop();
    liveRef.current = null;
    setLive(false);
    verifiedRef.current = false;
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

  function toggleSarvam(on: boolean) {
    setTtsVendor(on ? "sarvam" : "browser");
    setVoicePwError("");
    // This browser may have typed the password already (7-day cookie): then don't ask again.
    if (on) fetch("/api/voice-unlock").then((r) => r.json()).then((d) => setVoiceUnlocked(!!d.unlocked)).catch(() => {});
  }

  async function callMe(e: React.FormEvent) {
    e.preventDefault();
    if (ttsVendor === "sarvam" && !voiceUnlocked) {
      if (!voicePw) return setVoicePwError("Type the password, or turn off this option.");
      setUnlocking(true);
      setVoicePwError("");
      try {
        const res = await fetch("/api/voice-unlock", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: voicePw }) });
        if (!res.ok) return setVoicePwError((await res.json().catch(() => null))?.error ?? "The password check did not work.");
        setVoiceUnlocked(true);
        setVoicePw("");
      } catch {
        return setVoicePwError("The password check did not work. Try again.");
      } finally {
        setUnlocking(false);
      }
    }
    ring();
  }

  function ring() {
    resetCall();
    setPhase("ringing");
    stopRingRef.current = startRingtone();
    if (window.innerWidth < 1024) phoneRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }); // phone sits below the text on small screens
  }

  function decline() {
    stopRingRef.current?.();
    setPhase("prepare");
  }

  function restart() {
    resetCall();
    setPhase("choose");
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
    liveRef.current?.stop();
    liveRef.current = null;
    if (history.length > 1) endCall();
    else { setPhase("prepare"); resetCall(); }
  }

  const secs = callStart && now ? Math.max(0, Math.floor(((phase === "ended" ? callEnd : now) - callStart) / 1000)) : 0;
  const timer = `${String(Math.floor(secs / 60)).padStart(2, "0")}:${String(secs % 60).padStart(2, "0")}`;
  const clock = now ? new Date(now).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kolkata" }) : "";
  const day = now ? new Date(now).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Kolkata" }) : "";
  const stateText = status.ended ? "The agent ended the call" : status.locked ? "Identity locked. The call stops."
    : busy ? "Connecting…" : status.closing && voice === "off" ? "Call ends soon. Type to continue." : status.closing && voice === "listening" ? "Call ends soon. Speak to continue." : { off: keypad ? "Text mode" : "Microphone off", listening: "Listening…", thinking: "Thinking…", speaking: "Speaking…" }[voice];
  const identity = status.locked ? { t: "Identity locked", c: "red" } : status.verified ? { t: "Identity verified", c: "green" } : { t: "Not verified", c: "gray" };

  const stepIndex = { welcome: -1, choose: 0, prepare: 1, ringing: 2, call: 3, ended: 4 }[phase];

  return (
    <main className="mx-auto grid min-h-dvh w-full max-w-[1200px] grid-cols-1 gap-12 px-5 py-8 sm:px-8 lg:h-dvh lg:py-[min(2.5rem,4vh)] lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-20 lg:overflow-hidden">
      {/* Left: a guide that moves with the call (scrolls on its own on desktop, so the page fits one screen) */}
      <div className="flex min-w-0 flex-col lg:h-full lg:overflow-y-auto lg:pr-2">
        <header className="flex items-center justify-between border-b border-line pb-4">
          <p className="font-mono text-xs tracking-wide text-stone">AI voice agent <span className="hidden text-dust sm:inline">/ EMI reminders</span></p>
          <nav className="flex items-center gap-5 whitespace-nowrap font-mono text-xs text-stone">
            <a href="/privacy" className="transition hover:text-bone">Privacy</a>
            <a href="/admin" className="transition hover:text-bone">Admin →</a>
          </nav>
        </header>

        {/* Step content sits in the middle of the screen height, so no empty half below it */}
        <div className="flex flex-1 flex-col lg:justify-center lg:pb-[8vh]">
        {phase !== "welcome" && <Progress step={stepIndex} />}

        {phase === "welcome" && (
          <div key="welcome" className="rise flex flex-col">
            <h1 className={H1}>Get a call from<br />an <em className="text-amber">AI agent</em>.</h1>
            <p className={LEAD}>An AI agent calls you about a loan payment. You act as the customer. The call takes approximately 2 minutes.</p>
            <button onClick={() => setPhase("choose")} className={`${btn} mt-8 self-start px-6`}>Start</button>
            <p className="mt-4 text-[13px] text-dust">Use Chrome. The persons in this demo are not real.</p>
          </div>
        )}

        {phase === "choose" && (
          <div key="choose" className="rise flex flex-col">
            <h1 className={H1}>Select a <em className="text-amber">person</em>.</h1>
            <p className={LEAD}>You act as this person on the call.</p>
            <ul className="mt-[min(2rem,3.5vh)] grid gap-2 sm:grid-cols-2">
              {borrowers.map((x) => (
                <li key={x.id}>
                  <button
                    onClick={() => { setBorrowerId(x.id); setPhase("prepare"); }}
                    className="group flex h-full w-full flex-col gap-1 rounded-xl border border-edge/60 p-4 text-left transition hover:border-amber hover:bg-amber/[0.07]"
                  >
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="text-[16px] text-bone">{x.playAs}</span>
                      <span className="font-mono text-xs text-dust">{x.language}</span>
                    </span>
                    <span className="text-[13px] leading-snug text-stone">{x.scenario}</span>
                  </button>
                </li>
              ))}
            </ul>
            <button onClick={() => setPhase("welcome")} className={BACK}>← Back</button>
          </div>
        )}

        {phase === "prepare" && (
          <form key="prepare" onSubmit={callMe} className="rise flex flex-col">
            <h1 className={H1}>You are <em className="text-amber">{b.playAs}</em>.</h1>
            <p className={LEAD}>{b.scenario}</p>
            <div className="mt-[min(2rem,3.5vh)] max-w-[46ch] border-l-2 border-amber pl-4">
              {b.phoneLast4 ? <>
                <p className="text-[15px] text-stone">The agent asks you to confirm who you are. Say these 4 digits:</p>
                <p className="mt-2 font-mono text-5xl tracking-[0.25em] text-bone">{b.phoneLast4}</p>
              </> : <p className="text-[15px] leading-relaxed text-stone">The agent asks for {b.name}. Say that {b.name} is not there. You do not know the 4 digits. The agent must not tell you about the loan.</p>}
            </div>
            {/* Options come before the call, so the one action on this screen stays last */}
            <fieldset className="mt-8 max-w-[52ch]">
              <legend className="eyebrow text-stone">Call options</legend>
              <div className="mt-2 divide-y divide-line border-y border-line">
                <Option on={bargeIn} set={setBargeIn} title="Interrupt the agent" note="Talk while the agent talks. The agent stops and listens.">
                  <span className={`mt-1.5 flex items-start gap-1.5 text-[13px] leading-snug ${bargeIn ? "text-amber" : "text-stone"}`}>
                    <span className="mt-px shrink-0"><HeadphonesIcon /></span> Use only with headphones. On speakers, the agent hears itself and stops.
                  </span>
                </Option>
                <Option on={hybrid} set={setHybrid} title="Speech-to-speech" tag="Experimental" note="Our code checks your 4 digits. Then Gemini Live talks with you in a more natural voice." />
                <Option on={ttsVendor === "sarvam"} set={toggleSarvam} title="Sarvam voice" tag="Password" note="A more natural Indian voice. For HR and company visitors who have the password." />
                {ttsVendor === "sarvam" && !voiceUnlocked && (
                  <div className="py-3.5 text-[13px]">
                    <label htmlFor="voice-pw" className="text-stone">Password for the Sarvam voice</label>
                    <input id="voice-pw" type="password" value={voicePw} onChange={(e) => setVoicePw(e.target.value)} autoFocus autoComplete="off" className="field mt-1.5 w-full text-[14px]" aria-invalid={!!voicePwError} aria-describedby={voicePwError ? "voice-pw-error" : undefined} />
                    {voicePwError && <p id="voice-pw-error" role="alert" className="mt-1.5 text-stop">{voicePwError}</p>}
                  </div>
                )}
              </div>
            </fieldset>
            <button type="submit" disabled={unlocking} className={`${btn} mt-6 self-start px-6`}><PhoneIcon className="h-4 w-4" /> {unlocking ? "Checking…" : "Call me"}</button>
            <p className="mt-3 text-[13px] text-dust">Allow the microphone when Chrome asks.</p>
            <button type="button" onClick={() => setPhase("choose")} className={BACK}>← Select a different person</button>
          </form>
        )}

        {phase === "ringing" && (
          <div key="ringing" className="rise flex flex-col">
            <h1 className={H1}><em className="text-amber">Answer</em> the call.</h1>
            <p className={LEAD}>Push the green button to talk. Or select <span className="text-bone">Answer by text</span>.</p>
          </div>
        )}

        {phase === "call" && (
          <div key="call" className="rise flex flex-col">
            <h1 className={H1}>Talk to <em className="text-amber">the agent</em>.</h1>
            <div className="mt-[min(2rem,3.5vh)] grid gap-8 sm:grid-cols-2">
              <div>
                <p className="eyebrow text-stone">{b.phoneLast4 ? "Your 4 digits" : "The 4 digits"}</p>
                {b.phoneLast4
                  ? <p className="mt-3 font-mono text-5xl tracking-[0.25em] text-bone">{b.phoneLast4}</p>
                  : <p className="mt-3 text-[14px] leading-relaxed text-stone">You do not know them.</p>}
                {status.verified && <p className="mt-2 text-[13px] text-go">The agent confirmed who you are.</p>}
              </div>
              <Character b={b} />
            </div>
            <div className="mt-[min(2rem,3.5vh)] border-t border-line pt-4">
              <p className="eyebrow text-stone">You can try this</p>
              <ul className="mt-3 flex flex-col gap-2 text-[14px] text-stone">
                {(b.phoneLast4 ? TRY : TRY_THIRD_PARTY).map((t) => <li key={t} className="flex gap-2"><span className="text-amber">→</span>{t}</li>)}
              </ul>
            </div>
            <p className="mt-6 text-[13px] text-dust">{keypad ? "Write your reply on the phone." : "Speak. Then stop and wait for the agent."} Push the red button to end the call.</p>
          </div>
        )}

        {phase === "ended" && (
          <div key="ended" className="rise flex flex-col">
            <h1 className={H1}>Read the <em className="text-amber">result</em>.</h1>
            <p className={LEAD}>The agent wrote down the result of the call. Give the call a score on the phone.</p>
            {history.length > 0 && (
              <details className="group mt-6 border-t border-line text-[13px]">
                <summary className="flex cursor-pointer list-none items-center justify-between py-2 text-stone hover:text-bone">
                  Read the full call <span className="font-mono text-dust">{history.length} lines <span className="inline-block transition group-open:rotate-45">+</span></span>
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
            {policy && policy.length > 0 && <p className="mt-3 text-[12px] text-dust" title={policy.join("; ")}>In real use, the RBI rules for calls stop this call. The demo lets it continue.</p>}
            {feedbackSent
              ? <button onClick={restart} className={`${btn} mt-8 self-start px-6`}>Start again</button>
              : <button onClick={restart} className={BACK}>Skip and start again</button>}
          </div>
        )}
        </div>
      </div>

      {/* Right: the phone */}
      <div ref={phoneRef} className={`flex flex-col items-center gap-5 lg:self-center ${phase === "ringing" || phase === "call" ? "order-first lg:order-none" : ""}`}>
        <div className="relative w-full max-w-[360px] rounded-[3rem] lg:w-[min(380px,calc((100dvh-8.5rem)*0.45))] lg:max-w-none bg-[#2a2a27] p-[3px] shadow-[0_30px_80px_-20px_rgb(0_0_0/0.8)]">
          <div className="rounded-[2.85rem] bg-black p-[9px]">
            <div className="relative flex aspect-[9/19.2] flex-col overflow-hidden rounded-[2.35rem] bg-[#0c0c0b]">
              <div className="absolute left-1/2 top-[10px] z-20 h-[26px] w-[92px] -translate-x-1/2 rounded-full bg-black" />
              <div className="relative z-10 flex items-center justify-between px-7 pt-[15px] text-[13px] font-medium tabular-nums text-bone">
                <span>{clock}</span>
                <StatusIcons />
              </div>

              {(phase === "welcome" || phase === "choose" || phase === "prepare") && (
                <div className="rise flex flex-1 flex-col items-center px-6 pt-10 text-center">
                  <p className="text-[13px] text-stone">{day}</p>
                  <p className="mt-1 text-[68px] font-light leading-none tracking-tight">{clock}</p>
                  {phase === "prepare" && (
                    <div className="mt-auto mb-6 w-full rounded-2xl bg-ink-2/80 p-3 text-left">
                      <p className="eyebrow">This phone</p>
                      <p className="mt-1 text-[15px]">{b.name}</p>
                    </div>
                  )}
                  <p className={`mb-8 text-[12px] text-dust ${phase === "prepare" ? "" : "mt-auto"}`}>No calls</p>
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
                  <button onClick={() => answer(false)} className="mb-7 text-[12px] text-dust underline-offset-4 hover:text-stone hover:underline">Answer by text</button>
                </div>
              )}

              {phase === "call" && (
                <div className="flex min-h-0 flex-1 flex-col px-6 pt-8">
                  <div className="text-center">
                    <p className="text-[26px] leading-tight">{lender}</p>
                    <p className="mt-1 font-mono text-[13px] tabular-nums text-stone">{busy && history.length < 1 ? "calling…" : timer}</p>
                  </div>
                  <div className="mt-3 flex justify-center gap-2"><Badge tone={identity.c}>{identity.t}</Badge>{live && <Badge tone="gray">Gemini Live</Badge>}</div>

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
                    <RoundButton label="Keypad" on={keypad} disabled={live} onClick={() => { if (voice !== "off") stopVoice(); setKeypad((k) => !k); }}><KeypadIcon /></RoundButton>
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
                      <Row k="Result"><Badge tone={outcomeTone(outcome.outcome)}>{label(outcome.outcome)}</Badge></Row>
                      {outcome.promised_amount != null && <Row k="Amount"><span className="font-mono">₹{outcome.promised_amount.toLocaleString("en-IN")}</span></Row>}
                      {outcome.promised_date && <Row k="Date"><span className="font-mono">{new Date(`${outcome.promised_date}T00:00:00`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" })}</span></Row>}
                      <Row k="Mood"><span className="capitalize text-stone">{outcome.sentiment}</span></Row>
                      {outcome.callback && <Row k="Next"><span className="text-stone">A person will call you</span></Row>}
                      <div className="py-2.5 leading-snug text-stone">{outcome.summary}</div>
                    </dl>
                  )}
                  {feedbackSent ? (
                    <p role="status" className="mt-5 text-center text-[13px] text-stone">Thank you. We saved your score.</p>
                  ) : (
                    <form onSubmit={sendFeedback} className="mt-5 flex flex-col gap-3 text-[13px]">
                      <fieldset>
                        <legend className="eyebrow mb-2">Give a score</legend>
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
                      <textarea id="comment" value={comment} onChange={(e) => setComment(e.target.value)} maxLength={1000} rows={2} placeholder="What was good or bad? (optional)" className="field resize-none text-[13px]" />
                      <button type="submit" disabled={!rating} className={btn}>Send</button>
                    </form>
                  )}
                  {error && <p role="alert" className="mt-3 text-[12px] text-stop">{error}</p>}
                </div>
              )}

              <div className="mx-auto mb-2 h-[4px] w-28 shrink-0 rounded-full bg-bone/80" />
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}


// Prepare screen: one call option. The whole row is the switch, so the text is a large target too.
function Option({ on, set, title, tag, note, children }: { on: boolean; set: (v: boolean) => void; title: string; tag?: string; note: string; children?: React.ReactNode }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => set(!on)}
      className="group flex w-full items-start justify-between gap-6 py-3.5 text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber"
    >
      <span className="flex flex-col">
        <span className="flex items-baseline gap-2 text-[15px] text-bone">
          {title}
          {tag && <span className="font-mono text-xs text-dust">{tag}</span>}
        </span>
        <span className="mt-0.5 text-[13px] leading-snug text-stone">{note}</span>
        {children}
      </span>
      <span aria-hidden className={`relative mt-0.5 h-5 w-9 shrink-0 rounded-full border transition ${on ? "border-amber bg-amber" : "border-edge bg-ink-2 group-hover:border-stone"}`}>
        <span className={`absolute top-1/2 h-3.5 w-3.5 -translate-y-1/2 left-[2px] rounded-full transition-[translate,background-color] duration-150 ${on ? "translate-x-4 bg-ink" : "bg-stone"}`} />
      </span>
    </button>
  );
}

const TRY = ["Ask for more time.", "Say that you paid.", "Ask: \"Are you a robot?\""];
const TRY_THIRD_PARTY = ["Say when he comes back.", "Ask: \"Why do you call?\"", "Ask: \"Are you a robot?\""];
const H1 = "mt-[min(2.5rem,4vh)] font-serif text-[clamp(2.5rem,min(4.6vw,6.4vh),4.25rem)] leading-[0.95] tracking-[-0.01em]";
const LEAD = "mt-4 max-w-[46ch] text-[16px] leading-relaxed text-stone";
const BACK = "mt-8 self-start font-mono text-xs text-dust transition hover:text-stone";

function Progress({ step }: { step: number }) {
  const steps = ["Select", "Prepare", "Answer", "Talk", "Result"];
  return (
    <ol className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono sm:gap-2 text-xs" aria-label="Progress">
      {steps.map((s, i) => (
        <li key={s} className="flex items-center gap-2 whitespace-nowrap" aria-current={i === step ? "step" : undefined}>
          <span className={i === step ? "text-amber" : i < step ? "text-stone" : "text-dust"}>{String(i + 1).padStart(2, "0")} {s}</span>
          {i < steps.length - 1 && <span className={`hidden h-px w-6 sm:block ${i < step ? "bg-stone" : "bg-line"}`} />}
        </li>
      ))}
    </ol>
  );
}

function Character({ b }: { b: BorrowerOption }) {
  return (
    <div>
      <p className="eyebrow text-stone">You are</p>
      <p className="mt-2 font-serif text-3xl leading-none">{b.playAs}</p>
      <p className="mt-2 text-[14px] leading-relaxed text-stone">{b.scenario}</p>
      <p className="mt-1 text-[13px] text-dust">Language: {b.language}.</p>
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

function HeadphonesIcon() {
  return <svg {...icon} width={15} height={15}><path d="M4 15v-3a8 8 0 0 1 16 0v3" /><rect x="3" y="14" width="4" height="6" rx="1.5" /><rect x="17" y="14" width="4" height="6" rx="1.5" /></svg>;
}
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
