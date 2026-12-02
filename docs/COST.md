# Cost per conversation

Measured with `npm run cost` (read-only script over the calls in Neon), 3 Dec 2026.
Sample: 7 calls (6 voice), mostly short test calls. Re-run after the Phase 6 test calls for a real average.

## What an average call uses

| | Per call |
|---|---|
| Turns (caller + agent) | 9.3 |
| LLM calls (agent replies that reached the AI + 1 outcome extraction) | 5.1 |
| LLM input / output tokens | ~2,970 / ~240 (estimated from characters) |
| Caller audio | ~11 s spoken, **~39 s billed** by Groq (10 s minimum per request) |
| Agent speech | ~720 characters |

Each LLM call re-sends the system prompt and the whole conversation so far, so input tokens grow with every turn.

## Price list (official pages, checked 3 Dec 2026; USD at an assumed ₹88)

| Component | Vendor / model | Paid price | Source |
|---|---|---|---|
| LLM (primary) | Gemini 3.5 Flash-Lite | $0.30 / 1M input, $2.50 / 1M output tokens | ai.google.dev/gemini-api/docs/pricing |
| LLM (backup) | Groq openai/gpt-oss-120b | $0.33 / 1M input, $0.71 / 1M output | console.groq.com/docs/models |
| STT (today) | Groq whisper-large-v3 | $0.111 / audio hour, min 10 s per request | console.groq.com/docs/models, /docs/speech-to-text |
| STT (Indian) | Sarvam STT | ₹0.49 / minute | sarvam.ai/api-pricing |
| TTS (today) | Browser speechSynthesis | ₹0 | — |
| TTS (Indian) | Sarvam Bulbul V4 Flash | ₹2.00 / 1,000 characters | sarvam.ai/api-pricing |
| Hosting | Vercel Pro (Hobby is non-commercial only) | $20 / month incl. $20 usage | vercel.com/pricing |
| Database | Neon Launch | $0.106 / CU-hour + $0.35 / GB-month; "typical $15/month" | neon.com/pricing |

## Cost per call by component (paid tiers)

| Component | Today's stack | Production voice (Sarvam both ways) |
|---|---|---|
| LLM (Gemini) | ₹0.13 | ₹0.13 |
| STT | ₹0.11 (Groq) | ₹0.09 (Sarvam) |
| TTS | ₹0 (browser) | ₹1.45 (Sarvam) |
| **Variable total** | **₹0.24** | **₹1.66** |

TTS is ~87% of the production-voice cost; the LLM is under 10%.

## At scale (per month)

| | Free tiers (now) | 1,000 calls | 100,000 calls |
|---|---|---|---|
| Variable (production voice, ₹1.66/call) | ₹0 | ₹1,660 | ₹1,66,000 |
| Vercel Pro | ₹0 (Hobby) | ₹1,760 | ₹1,760 + usage (est. low) |
| Neon | ₹0 (Free) | ~₹1,320 | ~₹2,000–4,500 (more compute hours) |
| **Total** | **₹0** | **~₹4,700** | **~₹1.7–1.75 lakh** |
| **Per call, all-in** | ₹0 | **~₹4.7** | **~₹1.7** |

Not included: phone calls (telephony per minute, DLT/number rental; see step 8), human callback agents, Indian GST.

## Free-tier ceiling

Gemini free = 500 requests/day ÷ 5.1 LLM calls per call ≈ **97 calls/day**. Our own caps are lower on purpose: 40 calls/day, 400 LLM requests/day, 150 AI turns per visitor. Groq STT free: 2,000 requests/day, 28,800 audio-seconds/day (10 s minimum each → ~2,000 voice turns/day).

## Levers if cost matters

1. TTS dominates: keep agent replies short (already a prompt rule), use Bulbul V4 Flash (₹2) not V3 (₹3), negotiate volume pricing (Business tier ₹1.60).
2. Groq's 10 s minimum makes a 2-second "haan" cost 5×: batch-free STT vendors billed per second (Sarvam) win on short turns.
3. LLM input grows with the conversation: Gemini context caching ($0.03 vs $0.30 per 1M) for the fixed system prompt.
4. Fixed costs (Vercel, Neon) matter only below ~1,000 calls/month.

## Known estimates (upgrade later)

- Tokens are estimated from characters (≈4 Latin / ≈2 Devanagari per token); exact counts need the LLM's `usageMetadata` logged per turn.
- Caller audio is estimated from transcript length (14 chars/s + 0.8 s); exact needs the clip length logged.
- USD→INR fixed at ₹88.
