// Browser-only: hear one spoken turn using Silero VAD, a small speech-detection model that runs on this device.
// It tells voice apart from breaths, coughs and fans, so noise doesn't reach (and fool) speech-to-text.
import { MicVAD, utils } from "@ricky0123/vad-web";

export type HeardTurn = { audio: Blob; speechMs: number; vadWaitMs: number };

const SILENCE_MS = 800; // pause that ends the turn

// Model + WebAssembly files load from a CDN, pinned to the installed versions (keep in sync with package.json).
const VAD_ASSETS = "https://cdn.jsdelivr.net/npm/@ricky0123/vad-web@0.0.31/dist/";
const ONNX_ASSETS = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/";

// onSpeechStart fires once real speech is detected: used to cut the agent off (barge-in).
export async function createListener(onSpeechStart: () => void) {
  let waiting: ((t: HeardTurn) => void) | null = null;
  const vad = await MicVAD.new({
    model: "v5",
    baseAssetPath: VAD_ASSETS,
    onnxWASMBasePath: ONNX_ASSETS,
    startOnLoad: false,
    positiveSpeechThreshold: 0.5, // model's "this is speech" confidence needed to start
    negativeSpeechThreshold: 0.35,
    redemptionMs: SILENCE_MS,
    minSpeechMs: 300, // shorter blips are a "misfire" and ignored
    preSpeechPadMs: 300, // keep a little audio from just before speech began
    onSpeechRealStart: onSpeechStart, // only after minSpeechMs, so a cough doesn't count
    onSpeechEnd(samples) {
      if (!waiting) return;
      const done = waiting;
      waiting = null;
      vad.pause();
      done({
        audio: new Blob([utils.encodeWAV(samples, 1, 16000, 1, 16)], { type: "audio/wav" }),
        speechMs: Math.round(samples.length / 16) - 300,
        vadWaitMs: SILENCE_MS, // the turn ends exactly this long after the last voiced frame
      });
    },
  });

  return {
    // Resolves with the next spoken turn, or null if stopped.
    nextTurn(signal: AbortSignal): Promise<HeardTurn | null> {
      return new Promise((resolve) => {
        if (signal.aborted) return resolve(null);
        waiting = resolve;
        signal.addEventListener("abort", () => { waiting = null; vad.pause(); resolve(null); }, { once: true });
        vad.start();
      });
    },
    close: () => vad.destroy(),
  };
}
