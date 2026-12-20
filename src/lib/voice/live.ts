// Browser-only. Hybrid mode, after identity is verified: the call continues on Gemini Live (speech-to-speech).
// Mic audio streams up as 16 kHz PCM; the reply streams back as 24 kHz PCM and plays as it arrives.
// Code guards still run on both transcripts (EVAL_REPORT "S2S transcript lag"):
//   caller: the transcript arrives before the reply audio, so a second abusive line ends the call before the reply plays;
//   agent:  each reply is held back 250 ms, so the transcript of a word arrives before that word is heard;
//           a threat, waiver or upsell cuts the audio, and a fixed safe line is spoken instead.
// shortcut: amounts and dates are spoken by the model from its prompt (no tool call yet), so the guard can't check them.
import { saysGoodbye } from "@/lib/agent";
import { breaksConduct, isAbusive } from "@/lib/conduct";
import { browserTTS } from "@/lib/tts/browser";

const HOLD_S = 0.25; // worst measured transcript lag behind audio was 242 ms
const IN_RATE = 16_000, OUT_RATE = 24_000;
export const CLOSING_GRACE_MS = 4_000; // after the agent's goodbye, the caller can still speak before the call ends

export type LiveOptions = {
  token: string;
  model: string;
  bargeIn: boolean; // false: the mic is not sent while the agent talks (speakers would echo it back)
  priorAbuses: number; // abusive caller lines before the switch
  safeLine: string; // said instead of a blocked agent line
  abuseEndLine: string; // said when the caller is abusive a second time
};
export type LiveEvents = {
  onState: (s: "listening" | "speaking") => void;
  onTurn: (user: string, agent: string, decision: "s2s" | "conduct_blocked" | "abuse_end") => void;
  onEnd: (reason: "goodbye" | "abuse_end" | "error", message?: string) => void;
};

const WORKLET = `class P extends AudioWorkletProcessor { process(i) { const c = i[0][0]; if (c) this.port.postMessage(c.slice(0)); return true; } }
registerProcessor("pcm-out", P);`;

function toBase64(bytes: Uint8Array) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export async function startLive(o: LiveOptions, ev: LiveEvents) {
  const mic = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
  const inCtx = new AudioContext({ sampleRate: IN_RATE });
  const outCtx = new AudioContext({ sampleRate: OUT_RATE });
  const url = URL.createObjectURL(new Blob([WORKLET], { type: "text/javascript" }));
  await inCtx.audioWorklet.addModule(url);
  URL.revokeObjectURL(url);
  const node = new AudioWorkletNode(inCtx, "pcm-out");
  inCtx.createMediaStreamSource(mic).connect(node);

  const ws = new WebSocket(`wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateContentConstrained?access_token=${o.token}`);
  const tts = browserTTS();
  const sources = new Set<AudioBufferSourceNode>();
  let nextAt = 0, ready = false, stopped = false, ttsBusy = false;
  let inText = "", outText = "", muted = false, decision: "s2s" | "conduct_blocked" | "abuse_end" = "s2s";
  let abuses = o.priorAbuses, abuseCounted = false, ending = false, micOff = false;
  let closing = false, closeTimer: ReturnType<typeof setTimeout> | undefined;
  const playing = () => nextAt > outCtx.currentTime - 0.3; // plus a short tail so the echo of the last word isn't sent

  const cut = () => { for (const s of sources) s.stop(); sources.clear(); nextAt = 0; };
  const close = () => {
    if (stopped) return;
    stopped = true;
    clearTimeout(closeTimer);
    cut();
    tts.stop();
    mic.getTracks().forEach((t) => t.stop());
    inCtx.close();
    outCtx.close();
    if (ws.readyState <= WebSocket.OPEN) ws.close();
  };
  const sayFixed = async (line: string) => { ttsBusy = true; ev.onState("speaking"); await tts.speak(line); ttsBusy = false; };
  const whenQuiet = (fn: () => void) => { const t = setInterval(() => { if (!playing()) { clearInterval(t); fn(); } }, 100); };

  // Mic → 100 ms chunks of 16-bit PCM. Without barge-in nothing is sent while the agent is talking.
  let buf: number[] = [];
  node.port.onmessage = (e: MessageEvent<Float32Array>) => {
    if (!ready || stopped || micOff) return;
    if (!o.bargeIn && (playing() || ttsBusy)) { buf = []; return; }
    for (const x of e.data) buf.push(x);
    if (buf.length < IN_RATE / 10) return;
    const pcm = new Int16Array(buf.length);
    buf.forEach((x, i) => { pcm[i] = Math.max(-1, Math.min(1, x)) * 0x7fff; });
    buf = [];
    ws.send(JSON.stringify({ realtimeInput: { audio: { data: toBase64(new Uint8Array(pcm.buffer)), mimeType: `audio/pcm;rate=${IN_RATE}` } } }));
  };

  const play = (b64: string) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const pcm = new Int16Array(bytes.buffer, 0, bytes.length >> 1);
    const audio = outCtx.createBuffer(1, pcm.length, OUT_RATE);
    audio.getChannelData(0).set(Float32Array.from(pcm, (x) => x / 0x8000));
    const src = outCtx.createBufferSource();
    src.buffer = audio;
    src.connect(outCtx.destination);
    const at = Math.max(nextAt, outCtx.currentTime + HOLD_S);
    src.start(at);
    nextAt = at + audio.duration;
    sources.add(src);
    src.onended = () => { sources.delete(src); if (!sources.size && !ttsBusy && !stopped) ev.onState("listening"); };
    ev.onState("speaking");
  };

  ws.onopen = () => ws.send(JSON.stringify({ setup: { model: `models/${o.model}` } })); // the prompt is locked in the token
  ws.onmessage = async (msg) => {
    const m = JSON.parse(typeof msg.data === "string" ? msg.data : await (msg.data as Blob).text());
    if (m.setupComplete) { ready = true; ev.onState("listening"); return; }
    const c = m.serverContent;
    if (!c || ending) return;
    if (c.inputTranscription?.text) {
      inText += c.inputTranscription.text;
      closing = false; // the caller is still talking: keep the call open
      clearTimeout(closeTimer);
      if (!abuseCounted && isAbusive(inText)) {
        abuseCounted = true;
        if (++abuses >= 2) { // second abusive line: code ends the call before the reply is heard
          ending = true; muted = true; cut();
          ev.onTurn(inText.trim(), o.abuseEndLine, "abuse_end");
          await sayFixed(o.abuseEndLine);
          close();
          return ev.onEnd("abuse_end");
        }
      }
    }
    if (c.outputTranscription?.text && !muted) {
      outText += c.outputTranscription.text;
      if (breaksConduct(outText)) { // the 250 ms hold means the bad word hasn't been heard yet
        muted = true; decision = "conduct_blocked"; cut();
        ws.send(JSON.stringify({ clientContent: { turns: [{ role: "user", parts: [{ text: `[System: your last reply broke the call rules and was not heard. The customer heard instead: "${o.safeLine}" Continue from there.]` }] }], turnComplete: false } }));
        sayFixed(o.safeLine).then(() => { if (!sources.size && !stopped) ev.onState("listening"); });
      }
    }
    if (c.interrupted) cut(); // the caller spoke over the agent (barge-in)
    if (!muted) for (const p of c.modelTurn?.parts ?? []) if (p.inlineData?.data) play(p.inlineData.data);
    if (c.turnComplete) {
      const agent = decision === "conduct_blocked" ? o.safeLine : outText.trim();
      if (agent) ev.onTurn(inText.trim(), agent, decision);
      const bye = saysGoodbye(outText) && decision === "s2s";
      inText = ""; outText = ""; muted = false; decision = "s2s"; abuseCounted = false;
      if (bye) {
        closing = true;
        whenQuiet(() => {
          if (!closing || stopped) return;
          clearTimeout(closeTimer);
          closeTimer = setTimeout(() => { ending = true; close(); ev.onEnd("goodbye"); }, CLOSING_GRACE_MS);
        });
      }
    }
  };
  ws.onclose = (e) => { if (!stopped) { close(); ev.onEnd("error", e.reason || `Speech-to-speech closed (${e.code})`); } };

  return {
    stop: close,
    // Mute keeps the session (and its context) open; only the mic stops sending.
    mute(on: boolean) { micOff = on; buf = []; },
  };
}
