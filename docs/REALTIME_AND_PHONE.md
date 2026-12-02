# Path to real-time streaming and real phone calls

Design only (Phase 5). Building it is the optional paid "Later" phase in PLAN.md. Prices checked 3 Dec 2026.

## 1. Where we are

Turn by turn, in the browser: the caller finishes speaking → 0.8 s silence wait → upload the whole clip → Whisper (~0.3 s) → LLM (~0.8 s since the Singapore move) → full reply → browser voice starts. Measured 2 Dec: ~2.4 s from end of speech to first sound (before the region fix). No barge-in by default (laptop speakers echo the browser voice into the mic).

Target for a natural call: **< 1 s to first sound, and the caller can interrupt.**

## 2. Real-time streaming design

```
caller audio ──WebSocket──▶ call server (long-running, Mumbai/Singapore)
                              │ streaming STT: partial words while speaking + endpointing (~300 ms)
                              │ agent turn (same code: identity gate, conduct guard, fallback LLM)
                              │ LLM streams tokens ─▶ cut into sentences
                              │ each sentence: leak + conduct guard ─▶ streaming TTS
caller hears ◀──WebSocket── audio chunks (first sentence plays while the rest is generated)
```

What changes and why:

| Piece | Today | Streaming | Why |
|---|---|---|---|
| Server | Vercel functions (one request, then gone) | A long-running process holding WebSockets (Fly.io / Railway / a small VM) | Serverless functions can't keep a call's audio connection open |
| End of turn | 0.8 s silence in the browser (Silero VAD) | STT vendor endpointing on the live stream | Decide sooner, and on the server |
| STT | Upload a clip to Groq Whisper | Sarvam streaming STT (₹0.49/min, Indian languages) or Deepgram | Partial transcripts while the caller is still talking |
| LLM | Wait for the full reply | Stream tokens; speak sentence by sentence | First sound after the first sentence, not the whole reply |
| TTS | Browser voice | Sarvam Bulbul V4 Flash WebSocket (₹2/1K chars) | Starts in ~100s of ms, same Indian voice everywhere |
| Barge-in | Off by default | Caller speech while the agent talks → stop TTS, drop the rest of the reply | Phone audio has network echo cancellation, unlike laptop speakers |
| Guards | Check the full reply | Check each sentence before it is spoken | A sentence can't be unsaid; the identity gate is unchanged (it shapes the prompt, not the output) |

What stays: the agent logic (`agentReply`, identity gate, conduct guard, language mirroring), the swappable LLM/STT/TTS interfaces (each gets a streaming method), the fallback, the DB, observability, the admin page, compliance.

Expected latency budget: endpointing 0.3 s + STT final 0.1 s + LLM first sentence 0.3–0.5 s + TTS first audio 0.2 s ≈ **0.9–1.1 s**.

## 3. Real phone calls

Provider comparison (India, outbound, official pages):

| | Plivo | Twilio | Exotel |
|---|---|---|---|
| Outbound to Indian numbers | **₹0.38/min**, 30 s pulse | $0.0496/min to mobile (≈ ₹4.4) | Quote only |
| Live audio to our server | Audio streaming included | Media Streams | Voicebot / streaming applet |
| Number | ₹200/month | — | Plan-based |
| Extras | Answering-machine detection and recording free (recording kept 90 days) | AMD $0.0075/call | — |
| Start | $10 free credit, no card | Trial credit | Sales call |

Pick: **Plivo** (Indian pricing, streaming included, free credit for a test to our own phone). Exotel is the alternative large Indian lenders often already use.

Call flow: our server asks Plivo to dial → borrower answers (AMD hangs up on voicemail) → Plivo opens a WebSocket with the call audio (8 kHz) → the streaming pipeline above → hang-up → outcome extraction and callback task, exactly as today.

## 4. Rules that start to apply with real calls

| Rule | What it means | Already in the code |
|---|---|---|
| TRAI 1600 series | Banks and NBFCs must make service/transactional calls from a '1600' number (commercial banks from 1 Jan 2026, other regulated entities phased in through early 2026). The lender, not us, owns it. | — (the lender's number) |
| Provider KYC | The calling business registers with Plivo/Exotel with company documents; an individual demo can't place production calls. | — |
| TRAI DLT / DND | Promotional calls need DLT registration and DND scrubbing; collections are service calls but still need the right header/number and consent records. | Consent noted in COMPLIANCE.md |
| RBI calling hours, frequency, "call me at X" | Switch `src/lib/policy.ts` from demo mode to **enforce** before dialling. | Yes (demo mode) |
| AI + recording disclosure, identity before details, no third-party disclosure | Unchanged. | Yes (fixed opening, identity gate, leak guard) |
| DPDP retention | Phone recordings would be new personal data: same 180-day deletion. | Yes (retention script) |

## 5. Cost per call with phone + streaming (estimate, 3-minute call)

| | ₹ |
|---|---|
| Plivo call: 6 pulses × ₹0.19 | 1.14 |
| Streaming STT for the whole call: 3 min × ₹0.49 | 1.47 |
| TTS (agent speech, from COST.md) | 1.45 |
| LLM (from COST.md) | 0.13 |
| **Variable per call** | **≈ 4.2** |

Plus the always-on call server and Plivo numbers (₹200 each per month). Streaming STT is billed for the whole call, not per turn, so it costs more than today's per-turn STT.

## 6. Phased plan

1. **Streaming in the browser** (2–3 days): call server with WebSockets, streaming STT/LLM/TTS, sentence-level guards, barge-in. Measure < 1 s. Needs a host for the server and Sarvam credits.
2. **One real phone call to our own phone** (1–2 days): Plivo free credit, audio-stream bridge, AMD. Demo-mode policy.
3. **Production** (needs a lender partner): their 1600 number and KYC, DLT/consent records, policy enforced, recordings under retention, human callback team for handoffs.
