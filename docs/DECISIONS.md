# Decisions and Lessons

## Decisions

| # | Decision | Alternatives | Why |
|---|----------|--------------|-----|
| 1 | Turn-by-turn browser voice on Vercel serverless | Real-time streaming (WebSocket server, LiveKit/Pipecat WebRTC) | Free and simple; costs natural interruptions and adds latency (~2–4 s vs <1 s target) |
| 2 | Swappable interfaces for STT, LLM, TTS and channel, chosen by env vars | Call each vendor directly | Swap free → paid, or web → phone, by config instead of rewrite ("ports and adapters") |
| 3 | STT: Groq Whisper large-v3-turbo; backups Deepgram ($200 credit, no card), Sarvam (Hinglish) | Browser Web Speech API, AssemblyAI | Most generous free audio allowance, no card, stops at limit (429) |
| 4 | LLM: Gemini Flash-Lite free tier; backup Groq gpt-oss-120b | OpenRouter free models | ~500 req/day vs Groq's ~200K tokens/day (~8 conversations). Free-tier data is used by Google → mock data only |
| 5 | TTS: browser speechSynthesis; upgrade Sarvam Bulbul / ElevenLabs free | Paid TTS now | ₹0 and unlimited; robotic voice is acceptable for learning |
| 6 | DB: Neon Postgres free; backup Supabase | Supabase first | No card, suspends instead of charging, doesn't pause after a week idle |
| 7 | One full-stack Next.js app (TypeScript, App Router) | Vite + separate Express backend | One project, one deploy, Vercel-native |
| 8 | Private GitHub repo under Eon-Vert | Public repo | Avoid leaked keys; go public after a secrets check |
| 9 | Shared-password gate: Next.js proxy + httpOnly cookie holding a SHA-256 of SITE_PASSWORD | Clerk / Auth.js user accounts; Vercel Password Protection (paid) | ~60 lines, ₹0, no vendor; no per-user identity, rotating the password logs everyone out |
| 10 | LLM adapter via raw REST fetch; vendor chosen by LLM_PROVIDER | Google @google/genai SDK; Vercel AI SDK | No dependency, readable; hand-written request shape, no built-in retries/streaming |
| 11 | Identity check in code (phone last 4) gates what the prompt contains; fixed reply when locked | Let the LLM judge identity from its prompt | Leak-proof by design; 4 digits is weak, real lenders add DOB/OTP |
| 12 | Stateless chat API: browser sends full history each turn | Server-side sessions / DB | No database yet; history is client-controlled and capped at 40 messages |
| 13 | STT behind a SpeechToText interface, vendor by STT_PROVIDER; Groq file-upload Whisper | Streaming STT (Deepgram/Sarvam WebSocket) | Works on serverless, ~0.3 s for a short clip; no partial transcripts while speaking |
| 14 | One /api/turn route runs STT then the shared agent turn; Whisper gets a domain vocabulary prompt | Separate STT and chat calls from the browser | One round trip; text and voice share one identity guardrail |
| 15 | Silero VAD in the browser (@ricky0123/vad-web), 0.8 s end-of-turn | Loudness threshold; push-to-talk; vendor endpointing (needs streaming) | Breaths/sighs no longer become turns; ~2 MB model from CDN |
| 16 | STT model whisper-large-v3, language pinned per borrower (hi/en), no vocabulary prompt | turbo; auto-detect; prompt hint | Better Hindi for ~+100 ms; auto-detect gave Urdu script / invented English; prompt leaked into silence. Hinglish shows in Devanagari; try Sarvam next |
| 17 | Wrong-digit answers get a fixed code reply | Trust the prompt instruction | LLM said "thank you for confirming" to wrong digits |
| 18 | TTS behind a TextToSpeech interface; browser speechSynthesis; voice picked by script (Devanagari → hi-IN, else en-IN) | Sarvam Bulbul, ElevenLabs | ₹0, no network; robotic, voices differ per device |
| 19 | Barge-in opt-in (checkbox, default off); default mic paused while the agent speaks (half-duplex) | Barge-in with Silero; stricter VAD while speaking; headphones only | Agent cut itself off on laptop speakers (browser voices bypass echo cancellation); revisit with server TTS audio |
| 20 | Plain SQL schema file + setup script, Neon HTTP driver; CHECK constraints for outcome enum, rating, sentiment | Prisma / Drizzle ORM with migrations | No extra tooling; DB rejects invalid outcomes; schema changes are manual |
| 21 | Outcome extracted by a separate LLM call at "End call", from the DB transcript; JSON validated with a Zod schema; dispute / hardship / human → callback task | Track outcome turn by turn; Gemini JSON-schema mode | Simple agent prompt, one extra request per call; vendor-neutral (works with any LLM) |
| 22 | Sarvam Bulbul v4 Flash TTS (Roopa: hi recovery / en conversational) as a per-call option (default browser), via a server route; STT stays Groq | Sarvam for STT too; Sarvam default | Better Indian voice where it matters; ₹100 credits ≈ 30 calls, so opt-in |
| 23 | Daily caps in a Postgres usage table (atomic upsert, fail closed) + 20-turn per-call cap; caps below vendor limits | Upstash/Redis rate limiter; per-tester accounts; rely on vendor 429s | No new service; one global budget, so a heavy tester can use it all |
| 24 | Defer sharing with testers to the end (with Phase 6 evaluation and tuning); build Phases 4–5 first | Invite friends now | Testers see the finished, compliant agent and their feedback drives final tuning; no early real-user signal |
| 25 | Opening line fixed in code (AI + lender + recording notice); unverified AI replies checked against a loan-word list (EN/Hinglish/Devanagari, ₹, 3+ digit numbers) and replaced with a fixed identity question if they leak | Prompt-only rules; a second LLM "judge" call | Free, instant, unit-tested; can over-block (asks for digits again) and misses unlisted paraphrases |
| 26 | Call-policy check (08:00–19:00 IST, 3 calls/day, 10/week, honour "call me at X") as one pure function; demo mode shows the result, never blocks | Enforce on the website; no check until real calls | Reviewers can demo any time and still see the rule; limits are our assumption (RBI sets none) |
| 27 | Conduct guard: word lists on agent replies (threats, shaming, waivers, upsell → fixed safe reply) and caller messages (abuse: warn once then end; manipulation: fixed refusal) | LLM judge / moderation API on every turn | Free, instant, unit-tested; misses paraphrases, may over-trigger |
| 28 | DPDP: public /privacy notice + manual retention script (180 days, dry run by default, cascade delete) | Vercel Cron auto-delete; no retention | Safe and free; relies on running it (RUNBOOK); cron is the upgrade |
| 29 | Language detected per caller message (script + Hindi word list); AI prompt and all fixed replies follow the current language | Fixed profile language; language-ID model / LLM detection | Free and testable; spoken Hinglish arrives from Whisper in Devanagari, so it is answered in Hindi |
| 30 | Observability: decision/model/stt_ms/llm_ms columns on turns + one JSON log line per turn (no transcript text) | Langfuse / Sentry / OpenTelemetry tracing | ₹0, no new service; Vercel Hobby logs last ~1 h, so the DB is the record; no dashboards yet |
| 31 | Save turns after the reply (Next.js after()); conversation id created in code, not by the DB | Await the DB before replying (old); a queue service | ~50–200 ms less per turn; a failed save is only logged, so a turn can rarely be missing from the transcript |
| 32 | LLM fallback: Gemini primary → Groq openai/gpt-oss-120b; one retry only on blips (timeout/5xx/network), 429/auth fail over at once; 10 s timeout | Retry Gemini with backoff; second Gemini model; paid OpenAI | Free, sub-second backup; different model may phrase things differently (guards still apply); worst case ~21 s |
| 33 | Monitoring: /api/health (DB, Gemini, Groq via model-info endpoints; caps ≥ 80% and backup-LLM share as warnings) run by a GitHub Actions workflow, manual for now (hourly schedule = one line, ~$1.50 of $12/month; switch on when testers start) | UptimeRobot / Better Stack; Vercel Cron (daily on Hobby); Sentry | ₹0, no new account, no quota spent; GitHub may delay scheduled runs, email to one account only |
| 34 | Security: HMAC-signed conversation history; 10 wrong passwords/day per visitor then locked; 150 AI turns/day per visitor (salted IP hash in usage table); prompt rule against caller instructions; basic security headers | Server-side history from DB; per-user accounts / Upstash rate limiter; CAPTCHA | ₹0, no new service, stateless kept; shared networks share a cap; password rotation ends live calls |
| 35 | Admin: /admin behind SITE_PASSWORD + ADMIN_PASSWORD (8 h cookie, same lockout); borrowers moved to the DB (code list = seed only); Server Action re-checks auth and validates with Zod | Neon console / Retool; admin framework; per-admin accounts | ₹0, no new service; no per-admin identity or edit audit trail; no delete |
| 36 | Cost measured by a read-only script over real calls (npm run cost) + docs/COST.md; tokens/audio estimated from text | Spreadsheet estimate; log exact usage per turn now | Re-runnable on Phase 6 data; ±estimates until usageMetadata and clip length are logged |
| 37 | Load test: text-only script against the live site (10 parallel calls × 3 turns + 30 parallel health checks), cleans up after itself | k6 / Artillery; voice load test | No new tool, saves STT quota; doesn't measure STT under load. Result: 30/30 ok, p95 1.9 s, 9/30 on the Groq backup |
| 38 | Vercel functions in sin1 (Singapore), same region as Neon (vercel.json) | Default iad1 (US East); bom1 (Mumbai, nearer callers) | DB round trip 215 → ~5 ms; AI turn p50 1.67 → 0.81 s; Hobby allows one region only, no failover region |
| 39 | Real-time/phone path (design only): WebSocket call server + streaming STT/LLM/TTS, guards per sentence; Plivo for telephony | Twilio (≈ 11× per minute); Exotel (quote); keep turn-by-turn | < 1 s target and barge-in; needs an always-on server, paid credits and a lender's 1600 number/KYC |
| 40 | Phase 6 automated text tests run on Groq gpt-oss-120b (`LLM_PROVIDER=groq LLM_FALLBACK=none`), keeping Gemini's 500/day for live use | Run tests on Gemini (the production model) | Saves Gemini quota (1,000/day on Groq); tests a different model than callers get, so spot-check key scenarios on Gemini; Groq 8K tokens/min ≈ 3 turns/min, so suites run slowly |
| 41 | Phase 6 simulator: scripted caller lines run through the real `agentReply()`; graded by code checks + LLM judge (criteria read from TEST_PLAN.md); Node import hook instead of a new dependency | LLM-simulated borrower; tsx; eval platform (Coval, Hamming) | Deterministic and ~half the requests; less natural callers; judge uses the same model family as the agent, so it is lenient and needs spot-checking |

## Mistakes and gotchas

- "ENOENT … package.json" = wrong folder. Run `pwd`, then `cd` into the project.
- Don't run create-next-app from inside the project; it makes a nested duplicate.
- Several GitHub accounts on one Mac: pushing as the right account doesn't make commits show as that account. Set `git config user.email` per repo.
- Node 25 locally vs Node 22/24 on Vercel: first suspect for "works locally, breaks on Vercel".
- Free-tier limits change often (Gemini cut its free tier in Oct 2026). Re-check official pages before relying on them.
- Always `cd` into the project (check with `pwd`) before creating files or running npm; twice now a file landed in the home folder.
- `mv`/`cp` silently overwrite an existing file (lost .env.local this way). Use `mv -i` to be asked first.
- Gemini free tier (checked 2 Dec 2026): 3.5 Flash Lite 15 RPM / 250K TPM / 500 RPD; 3.6 Flash 5 / 250K / 20; Flash TTS models 3 / 10K / 10. Budget ≈ 45 ten-turn conversations/day; RPD resets midnight Pacific (1:30 pm IST).
- Groq free tier (checked 2 Dec 2026): whisper-large-v3-turbo 20 RPM / 2,000 RPD / 7,200 audio-s per hour / 28,800 audio-s per day; 429 at limit, no charge.
- Whisper invents text on silence/noise ("Thank you.", echoes of the prompt). Filter non-speech before STT; never send it a vocabulary prompt you would mind seeing in a transcript.
- Browser speechSynthesis is played by the OS, so Chrome echo cancellation can't remove it from the mic: no reliable barge-in without headphones.
- Measured latency (2 Dec 2026, live, turn-by-turn): ~2.4 s from end of speech to first sound; biggest hops: 0.8 s silence wait, ~1 s LLM.
- Hindi speakers read phone numbers in pairs ("सतहत्तर अट्ठासी" = 77 88); Whisper garbles these every time (live test, 2 Dec 2026), so voice identity checks fail for them. Known gap, left open to avoid cost; fix = Sarvam Saaras STT + Hindi 11–99 words. Workaround: type the digits.
- Vercel runs functions in iad1 (Washington DC) unless vercel.json sets `regions`. Check the x-vercel-id header (entry::function region) before assuming where code runs.
- The agent prompt has no "today": it resolved "next month's 20th" to a past date (S03 dry run). LLM judges are lenient: the judge passed that call; only the code check caught it.
