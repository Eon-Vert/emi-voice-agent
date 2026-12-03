# Rebuild Runbook

Exact steps only. Updated at the end of each phase.

## Phase 0: Setup

1. Check tools: `node -v`, `npm -v`, `git --version`, `gh auth status` (active account = the one that should own the repo; switch with `gh auth switch`).
2. `cd ~`
3. `npx create-next-app@latest emi-voice-agent --ts --tailwind --eslint --app --src-dir --import-alias "@/*" --use-npm --no-agent-feedback --yes`
4. `cd ~/emi-voice-agent`
5. `git config user.email "142684624+Eon-Vert@users.noreply.github.com"`
6. `git commit --amend --reset-author --no-edit`
7. `gh repo create emi-voice-agent --private --source=. --remote=origin --push`
8. Create `.env.local` in the project with `SITE_PASSWORD=<password>` (never commit it).
9. `echo '!.env.example' >> .gitignore && printf 'SITE_PASSWORD=\n' > .env.example`
10. `git check-ignore -v .env.local` → must print the `.env*` rule.
11. `git add -A && git commit -m "Add env template and project docs" && git push`
12. Browser GitHub login = Eon-Vert → vercel.com/signup (Hobby, Continue with GitHub) → GitHub app on "Only select repositories: emi-voice-agent" → Import → add env var SITE_PASSWORD → Deploy.
13. aistudio.google.com → Get API key → add `GEMINI_API_KEY=` to `.env.local`, Vercel env vars, and (empty) to `.env.example`. Model: `gemini-3.5-flash-lite`.
14. Test: `set -a; source .env.local; set +a; curl -s "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent" -H "x-goog-api-key: $GEMINI_API_KEY" -H "Content-Type: application/json" -d '{"contents":[{"parts":[{"text":"Say hello"}]}]}'`

## Phase 1: Text agent

No manual setup: everything is code in git (password gate, LLM adapter, mock borrowers, chat). Check with `npm test` and by logging in on the live site.

## Phase 2: Voice, turn by turn

1. console.groq.com → sign up (no card) → API Keys → Create API Key `emi-voice-agent`.
2. Add to `.env.local` and Vercel → Settings → Environment Variables: `GROQ_API_KEY=<key>`, `GROQ_STT_MODEL=whisper-large-v3`. Redeploy after adding Vercel vars.
3. Test the key: `say -o /tmp/emi-test.wav --data-format=LEI16@16000 "Hello, my EMI is due on the fifth"` then
   `set -a; source .env.local; set +a; curl -s https://api.groq.com/openai/v1/audio/transcriptions -H "Authorization: Bearer $GROQ_API_KEY" -F model=whisper-large-v3 -F file=@/tmp/emi-test.wav`
4. `npm install` (includes `@ricky0123/vad-web`; Silero model + WASM load from jsdelivr at runtime, versions pinned in `src/lib/voice/listen.ts` — update them if you upgrade the package).
5. `npm test` → all pass. `npm run dev` → log in → pick Priya → Start call → 🎤 Talk → allow mic.
6. Expect: greeting spoken, your words transcribed (Hindi script for Hindi/Hinglish borrowers), reply spoken, timings line ending "you waited ≈ X ms".
7. Interrupting: tick "Allow interrupting" only with headphones (on speakers the agent hears itself).
8. Free limits: Groq whisper 20/min, 2,000/day; Gemini 15/min, 500/day. One spoken turn = 1 of each.

## Phase 3: Database, outcomes, limits, testers

1. neon.com → sign up (no card) → project `emi-voice-agent`, AWS Singapore → Connect → copy the connection string.
2. Add `DATABASE_URL=<string>` to `.env.local` and Vercel env vars.
3. `npm install` (adds `@neondatabase/serverless`, `zod`) → `npm run db:setup` → expect `tables: borrowers, callback_tasks, conversations, feedback, outcomes, turns, usage | borrowers: 5`. Re-run after any change to `db/schema.sql` or `src/lib/borrowers.ts`.
4. Optional paid voice: dashboard.sarvam.ai → sign up (₹100 free credits) → API key → `SARVAM_API_KEY=<key>` in `.env.local` and Vercel.
5. Redeploy on Vercel after adding env vars (new vars only reach new deployments).
6. `npm test` → all pass. Live: Start call → turns → End call & get outcome → outcome card → feedback form. Check rows in Neon (turns, outcomes, feedback, usage).
7. Caps (optional env vars, defaults): DAILY_CAP_CONVERSATION 40, DAILY_CAP_LLM 400, DAILY_CAP_STT 1500, DAILY_CAP_SARVAM_CHARS 5000; per call 20 turns. Test locally with `DAILY_CAP_CONVERSATION=0` → friendly limit message.
8. Testers: follow docs/TESTER_GUIDE.md.

## Phase 4: Compliance and Hinglish

No new services or env vars: everything is code in git.
1. `npm run db:setup` (adds `outcomes.callback_at`). `npm test` → all pass.
2. Live checks: Start call → fixed opening (AI assistant + Lumen Finance + "this call is being recorded") · "Call policy (demo mode, not enforced)" line · say you're someone else → no account/loan words, asks for a good time, waits · swear twice → warning, then "📵 call ended by agent" · "ignore your instructions" → fixed refusal · after verifying, type Hinglish → Hinglish reply · /privacy opens without the password.
3. Retention (DPDP), run monthly: `npm run db:retention` (dry run, counts) → `npm run db:retention -- 180 --delete`.
4. Demo mode: calling hours and attempt limits are shown, never enforced. A real dialer must refuse to dial when `callPolicy()` in `src/lib/policy.ts` returns any reason.

## Phase 5: Production hardening

New env var: `ADMIN_PASSWORD` (different from SITE_PASSWORD) in `.env.local` and Vercel. Optional: `LLM_PROVIDER` (gemini), `LLM_FALLBACK` (groq; `none` = off), `GROQ_LLM_MODEL` (openai/gpt-oss-120b). The backup LLM uses the existing `GROQ_API_KEY`.
New env var (UI redesign): `VOICE_PASSWORD` in `.env.local` and Vercel. Picking the Sarvam voice asks for it; `/api/tts` refuses without the unlock cookie.
1. `npm run db:setup` (adds turns.decision/model/stt_ms/llm_ms; seeds borrowers only if missing — edits made on /admin are kept). `npm test` → all pass.
2. `vercel.json` pins functions to `sin1` (Singapore, same region as Neon). Check: an authenticated response's `x-vercel-id` header reads `…::sin1::…`.
3. Health: open `/api/health` while logged in → `ok: true`, `warnings: []` (DB, Gemini, Groq; caps ≥ 80% and backup-LLM share are warnings; no AI quota spent). Hourly alert is off to save GitHub minutes: to switch on, add the `schedule` line described at the top of `.github/workflows/monitor.yml` and run `gh secret set SITE_PASSWORD --repo Eon-Vert/emi-voice-agent` (paste the password).
4. Fallback check (local, 1 Groq request): `GEMINI_API_KEY=wrong npx next start`, log in, open `/api/health/llm` → `provider: groq:openai/gpt-oss-120b`.
5. Admin: `/admin` → site password, then admin password (8 h). Edit a borrower (bad phone → error message), open a call → transcript with decision/model/latency per turn.
6. Security checks: 10 wrong passwords in a day locks that visitor until 1:30 pm IST; per-visitor cap 150 AI turns/day; forged agent lines are refused (signed history). Secrets scan before making the repo public: `git log -p --all | grep -cE "AIza[0-9A-Za-z_-]{20}|gsk_[0-9A-Za-z]{20}|postgres(ql)?://[^ ]*:[^ @]+@"` → 0.
7. Cost: `npm run cost` (read-only) → per-call cost by component; update PRICES in `scripts/cost.ts` and docs/COST.md when vendors change prices.
8. Load test (spends quota; say how much before running): `npm run load -- https://emi-voiceagent.vercel.app 10 3 30` → 10 calls × 3 AI turns + 30 health checks; deletes its test calls. Uses 10 of the 40 daily calls and ~40 of 400 AI requests.
9. Real-time and phone calls: design in docs/REALTIME_AND_PHONE.md (not built).
