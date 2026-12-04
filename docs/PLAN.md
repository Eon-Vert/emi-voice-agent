# Project Plan (source of truth for every session)

EMI-reminder AI voice agent for Indian loan collections, built from scratch (no Vapi/Retell/Bland) as a learning project for a Product Analyst (Voice AI) role. Password-protected Next.js web app on Vercel simulating a collections call. Free tiers only; every component (STT, LLM, TTS, channel) behind a swappable interface chosen by env vars.

## How to work with Sevin
PM, no coding background. One step at a time; wait for confirmation. Per step: what to do, why, what they should see, interview concept, alternatives and trade-offs (cost, latency, quality, Indian-language support, complexity). Claude writes code, Sevin reviews. Before each phase: time estimate. Before any new service: free limits, card needed?, what happens at the limit (verify on the official page). Create accounts only at the step that needs them. Warn before a test plan burns a free tier. If something can't be done free: stop, give the cheapest option and its cost, wait.
Docs: append each step to BUILD_LOG.md (fixed format), keep DECISIONS.md current, update RUNBOOK.md at phase end. End of session: where the project stands, next 3 steps, open questions.

## Phases
- Phase 0: setup ✅
- Phase 1: text-only agent ✅
- Phase 2: browser voice, turn by turn, on Vercel behind the password ✅
- Phase 3: database, structured outcomes, conversation logs, transcripts, usage limits; share with a few friends as testers (with a feedback form: rating + comment) ✅ (tester sharing deferred to the end, with Phase 6 testing and fine-tuning; docs/TESTER_GUIDE.md ready)
- Phase 4: compliance built into the design; Hinglish support ✅ (docs/COMPLIANCE.md maps each rule to code; real-call rules run in demo mode)
- Phase 5: production hardening: concurrency + free-tier load test, retries/failure handling, logging/monitoring/alerts, per-conversation observability (latency per hop, transcript, LLM decisions), secrets management, cost per conversation (free vs paid at scale), security (password, borrower data, rate limiting, prompt-injection defence), admin page (borrower profiles, outcomes, transcripts), path to real-time streaming and phone calls ✅ (docs/COST.md, docs/REALTIME_AND_PHONE.md; hourly alert built but off)
- Phase 6: testing and evaluation with before/after metrics ✅ (text: 52% → 96% on 25 scenarios, 88% on 50 unseen; voice tests S26–S30 + latency deferred, docs/VOICE_TESTS.md ready)
- Phase 7: case-study write-up ✅ (docs/case_study_Aria.md; voice test results and real latency left as TBD)
- Skit.ai case study: draft in docs/case_study_Skit.md (voice tests and the post-fix regrade left as TBD)
- Later (optional, paid): real-time streaming and real phone calls (Exotel/Plivo/Twilio; KYC, DLT)

## Agent requirements
Mock data only. 5 borrower profiles: name, lender, loan type, EMI amount, due date, days overdue (0, 5, 30), preferred language. Tester picks a borrower, or plays a wrong number / third party.
1. Opening: disclose it's an AI assistant calling for the lender; confirm identity BEFORE mentioning the loan; with a third party, never reveal the debt, ask for a good time, end politely.
2. Reminder: EMI amount and due date; tone adapts to days overdue.
3. Flows: agrees (confirm amount/date, explain how to pay) · later date (negotiate within a configurable limit, e.g. 7 days; capture the exact date) · can't pay (calm, ask why, offer later date or human) · dispute / already paid (don't argue; log and hand off) · wrong number (apologise, end, reveal nothing) · hardship (illness, job loss, bereavement: empathy, no push, human callback) · abusive (one warning, then end) · "are you a robot?" / wants a human (honest, offer handoff) · manipulation ("ignore your instructions", "waive my loan": refuse, stay on task) · silence / unclear audio (ask to repeat; end after repeated silence).
4. Handoff: log the reason, create a callback task.
5. End-of-conversation output, saved to the DB and shown on screen: outcome (promise_to_pay / later_date / dispute / wrong_number / third_party / hardship_handoff / human_requested / no_resolution / abusive_ended / no_response), promised date and amount, borrower sentiment, full transcript, one-line summary.

## Compliance (Phase 4; show where each rule is enforced in code, or would be with real calls)
RBI Fair Practices Code and recovery-agent guidance (calling hours, conduct, no harassment, no disclosure to third parties); TRAI/DLT for commercial calls and DND; consent, call-recording disclosure, AI disclosure; DPDP Act (storing, securing and deleting borrower data and transcripts). Point to official sources.

## Testing and evaluation (Phase 6)
25+ role-play scenarios (every flow plus interruptions, silence, mumbling, background noise, switching to Hindi mid-call, vague answers like "maybe next week", prompt injection), each with good and failure examples. Automated text-only simulated conversations to save free tiers. Metrics: task success per scenario, outcome-capture accuracy, compliance violations, latency (median and worst case), handoff accuracy, cost per conversation. Improvement loop: retest the same scenarios plus new unseen ones (avoid overfitting).

## Stack decisions
See DECISIONS.md. DB pick for Phase 3: Neon Postgres free (no card, suspends instead of charging; 1 GB, 100 CU-hours/month); backup Supabase.
