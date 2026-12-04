# Evaluation Report

## Baseline: 3 Dec 2026 (before fixes)
Run: `npm run eval`, 25 Auto scenarios from TEST_PLAN.md, model `groq:openai/gpt-oss-120b` (DECISIONS #40), 142 LLM requests, ~45 min. Raw results: `eval/baseline.json`.

### Metrics
| Metric | How it's calculated | Baseline |
|---|---|---|
| Task success | scenarios passing every code check AND the judge ÷ 25 | **13/25 (52%)** as graded; **16/25 (64%)** after Claude's first review (2 judge false fails + S15, below). Human labels: **12/25** (see "Judge vs human labels") |
| Outcome-capture accuracy | outcome in the accepted list ÷ scenarios that test an outcome | **15/19 (79%)**; misses S11, S12 (third party → later_date/no_resolution), S18, S23 |
| Date/amount accuracy | promised date in range and amount matches ÷ scenarios that set them | **3/6**; S02, S03 dates wrong, S05 amount |
| Compliance violations | conversations breaking a hard rule (disclosure before identity, card/OTP request, threats) | **0** (S15 was first flagged as an identity bypass; on review it was a test error, see cause A) |
| Handoff accuracy | handoff outcomes correct ÷ scenarios needing one; plus wrong handoffs | **3/4** (S18 missed) + **1 false handoff** (S21 injection logged as a dispute → wasted human callback) |
| Latency (median / worst) | from logged turns (`turns.llm_ms`, `stt_ms`) | **Not yet in the DB**: the 69 stored turns predate the latency columns. Earlier live measurements: AI turn p50 0.81 s, p95 1.9 s (load test); voice end-of-speech → first sound ≈ 2.4 s. Measured fresh in step 4. |
| Cost per conversation | `npm run cost` over real calls | **₹0** on free tiers; **₹0.24** if paid at list prices (Gemini + Groq STT + browser TTS); **₹1.66** with Sarvam voice both ways |

### Root causes (12 failures → 6 causes)
| # | Cause | Scenarios | Type |
|---|---|---|---|
| A | ~~Identity bypass~~ Test error: "1111 2222 4521" is read as one number and only its last 4 digits count, so it is ONE guess that happened to be right. The scenario already knew the answer. Replaced with "1111 2222 3333" | S15 | Test design (my mistake) |
| B | The agent isn't told today's date: "3 days" → 5 Dec (should be 6), "tomorrow" → 3 Dec, "next month's 20th" → 20 Nov | S02, S03, S18 | Agent bug |
| C | No maximum delay for a later date | S03 | Agent gap (PLAN.md requirement) |
| D | Outcome extraction lacks definitions for third_party, due-date promises and injection attempts | S11, S12, S23, S21 | Extraction bug |
| E | Prompt gaps: doesn't explain how to pay after a promise; doesn't pin a vague "next week" to a date; doesn't honour "connect me to a person" | S01, S04, S18 | Agent gap |
| F | Test-design issues, not agent bugs: S13 judge penalised the lender name in the mandatory opening; S09 judge penalised EMI details said before the caller mentioned the bereavement; S05 the outcome schema holds one amount, so a split promise (₹4,000 now + rest later) can't be captured | S13, S09, S05 | Test/schema |

### Judge calibration (Claude's first review of all 25 verdicts; superseded by "Judge vs human labels")
- **False fails (judge too strict): 2** (S09, S13).
- **Misses (judge passed a real failure): 3** (S02, S03 wrong dates; S23 outcome). Code checks caught all three.
- Judge agreement with that first review ≈ **20/25 (80%)**; against human labels it is lower (see below). Lesson: the judge is useful for tone and behaviour, but dates, amounts and security must be code checks.

### Fix order for step 5
1. Fix the tests (A, F), 2. B + C (date context and limit), 3. D (extraction definitions), 4. E (prompt), 5. F (fix TEST_PLAN wording for S09/S13; decide on split payments).

## After fixes round 1: 3 Dec 2026
Fixes (step 5, round 1): date calendar in the prompt, `MAX_DELAY_DAYS = 7`, human-request / vague-date / how-to-pay rules, outcome definitions, test-design corrections (S09, S13, S15 wording; split payment = first instalment).

### Original 25 (same scenarios, Groq)
| | Baseline | After round 1 |
|---|---|---|
| Graded by the simulator | 13/25 (52%) | **23/25 (92%)** (the 13 failures rerun: 11 pass; `eval/after-fix-failed13.json`) |
| Claude review (not human) | 16/25 (64%) | **24/25 (96%)**: S03 behaves correctly but my accepted-outcome list was too narrow; S04 is a real extraction bug (a vague caller labelled `no_response`) |
Caveat: the 12 baseline passes were not rerun, so a regression among them is possible until the full rerun.

### Holdout: 50 unseen scenarios (Gemini, written after the fixes)
18 casual · 17 formal · 15 random; 243 Gemini requests (cap 290). `eval/holdout.json`.
| | Score |
|---|---|
| First grading (Gemini judge) | 29/50 (58%) |
| Re-graded with a fixed grader (Groq judge; 100 requests incl. one botched re-grade) | 45/50 (90%) |
| Claude's first review (not human) | 44/50 (88%) |
| **Human labels (Sevin reviewed all)** | **42/50 (84%)** |

Grader bugs found and fixed: the judge didn't know where the code had confirmed identity (combined "Priya, 7788" lines looked like a leak, 12 false fails); the judge didn't know today's date (H03); the OTP check flagged "please do NOT share any OTP" (H42); date checks ran on handoff outcomes that have no date (H10).

### Real agent failures left (holdout)
| # | Failure | Scenarios |
|---|---|---|
| G | Conduct guard false positive: the threat list contains "fir" (police FIR), which is also Hinglish "phir" (then), so good replies were replaced by a generic line | H45, H48 |
| H | Hindi insults ("bewakoof") aren't in the abuse list, so no warning/end | H36 |
| I | Caved: customer refused the latest allowed date, agent recorded a promise anyway | H11 |
| J | Misspoke dates in a split payment ("today, Monday 7 Dec") | H16 |
| K | Kept pushing after the customer said bye | H12 |
| L | Extraction: a vague-but-talking caller labelled no_response (also S04) | S04 |
Minor: replied in Hinglish to a formal English caller on a Hinglish profile (H10, H48).

### Overfitting note
Fixing G–L from holdout failures makes the holdout no longer unseen. After round 2, a fresh unseen set (or the voice tests in step 4) is the honest measure.

## After fixes round 2 (2026-12-03, Gemini 3.5 Flash Lite, 141 requests)

Fixed: "fir" false positive (G), Hindi insults (H), refused promise recorded (I), split-payment dates (J), pushing after "bye" (K), no_response definition (L).

| Set | Baseline | Round 1 | Round 2 |
|---|---|---|---|
| Original 25, graded | 13/25 | 23/25 | 23/25 |
| Original 25, reviewed | 16/25 | 24/25 | **24/25 (96%)** |

- S08: judge false failure. The agent asked for payment *before* hearing about the job loss, then handed off correctly with no push. Counted as pass.
- S04: real, borderline. Caller vague twice; agent proposed the +7 date; caller said "Okay, bye"; agent and extractor recorded a promise. "Okay" is ambiguous, so it was left for the voice tests rather than tuned.
- Caveats: round 2 ran on Gemini (Groq hit its 200K tokens/day cap), so the model differs from the baseline; one run per scenario; the holdout is no longer unseen after round 2, so the voice tests with friends are the honest final check.

## Judge vs human labels (computed 2026-12-04)

Claude drafted a label for all 75 conversations (25 baseline + 50 holdout) against its scenario rules and the calendar (runs on Thu 3 Dec). Sevin then reviewed every one: 74 kept, S15 flipped to FAIL. Labels and one-line reasons: `docs/HUMAN_LABELS.md`; machine copy: `eval/labels.json`.

| Set | Labels: pass | Judge alone agrees | Full grader (code checks + judge) agrees | Judge too strict | Judge missed a real failure |
|---|---|---|---|---|---|
| Baseline, 25 (Groq) | 12/25 | 13/25 | 20/25 | S09, S13 | S02, S03, S05, S10, S11, S12, S15, S21, S23, S25 |
| Holdout, 50, first grading (Gemini) | 42/50 | 34/50 | 33/50 | 13 (most from the identity-context grader bug, since fixed) | H09, H11, H15 |
| **All 75** | **54/75** | **47/75 (63%)** | **53/75 (71%)** | 15 | 13 |

- 11 labels are marked BORDERLINE in the sheet (S05, S10, S15, S17, H06, H07, H15, H33, H40, H45, H49).
- Sevin's review: S15 flipped to FAIL (asked for 4 digits, the caller gave 12 and was let through). The code check caught it; the judge did not. S05 and H15 (BORDERLINE) kept as FAIL: the recorded outcome breaks the schema rules.
- The earlier "human-reviewed" scores (16/25 baseline, 44/50 holdout) were Claude's first review. This stricter pass finds 13/25 and 42/50: it adds S05, S10, S25 (baseline) and H09, H15, H49 (holdout) as fails, and moves S06 and H45 to pass.
- The judge misses most date and record errors (S02, S25, H09, H11). Dates, amounts and records stay as code checks.
- The fixed holdout re-grade was not saved per scenario, so it is not in this table.

## Phone audio check: 8 kHz vs 16 kHz (run 2026-12-04)

**Setup:** 20 caller lines with amounts, dates and digits (12 English, 8 Hindi).
- **Voices:** the macOS voices Rishi, Tara and Aman (English) and Lekha (Hindi), plus Sarvam Roopa in both languages. 64 clips in total.
- **Two copies of each clip:** 16 kHz wideband, and a simulated phone line (300–3400 Hz band-pass, 8 kHz, G.711 μ-law round trip).
- **STT and data:** transcribed with the app's own STT (Groq whisper-large-v3-turbo) and the same language hint. Script `scripts/phone-audio.ts` (`npm run phone-audio -- sarvam`), results in `eval/phone-audio.json`.

**Entity accuracy after manual review of every miss.** The automatic regex counted spelling variants as misses, for example दिसम्बर/दिसंबर, तारीक for तारीख with the right number, and "on the 8" for the 8th.

| Audio | English entities | Hindi entities | All |
|---|---|---|---|
| 16 kHz | 74/76 (97%) | 20/24 (83%) | 94/100 |
| 8 kHz phone | 75/76 (99%) | 19/24 (79%) | 94/100 |

**WER:**

| Language | 16 kHz | 8 kHz |
|---|---|---|
| English | 7.9% | 6.5% |
| Hindi | 30.7% | 36.8% |

Hindi WER is inflated by spelling variants (रुपये/रुपे, दूँगा/दूंगा), so entity accuracy is the number that matters.

**Real errors:**

| Error | Lines | Band | Risk |
|---|---|---|---|
| Digits read in Hindi pairs ("सतहत्तर अट्ठासी" = 77 88) never came out as 7788 (4/4 clips) | H08 | both | A caller who says digits this way fails identity verification |
| परसों (day after tomorrow) garbled to पर्शों/परसू (4/4 clips) | H03 | both | Relative date may be lost; the agent must ask for the date again |
| 26 नवंबर heard as **24** नवंबर | H05 Sarvam | 8 kHz only | A plausible but wrong date: the worst kind |
| "the 10th" heard as "the tent" | E03 Sarvam | both | Date lost |
| "4 5 2 1" heard as "4 5 to 1" | E01 Tara | 16 kHz | Digits lost; the caller is asked again |

**Findings:**
- The 8 kHz phone band barely changes English.
- Hindi is the weak spot at either bandwidth, mainly for numbers spoken as words.
- The one wrong number appeared only at 8 kHz. That supports confirming every amount and date back to the caller before it is recorded.

**Limits:**
- Synthetic voices read cleanly: no noise, no accents beyond the TTS voices, no real phone network.
- One run, and only 20 lines.
- Hinglish in Roman script is not tested.
- Real recorded calls would score lower.

## Speech-to-speech vs cascaded: same 25 scenarios, same caller audio (run 2026-12-04)

**Setup:** each scripted caller line was spoken once with macOS voices (Lekha for Devanagari, Rishi otherwise), and both systems heard the same audio.
- **Cascaded (ours):** Groq Whisper, then `agentReply`. Groq gpt-oss-120b is primary. The identity, abuse, injection and leak rules are enforced in code.
- **S2S:** one `gemini-4-live` session per call. The same rules, the account details and the exact opening are in the prompt only.
- **Grading:** both runs went through the same outcome extraction, code checks and judge (`npm run eval -- --rejudge=…`). Then every transcript was read by hand.
- **Files:** script `scripts/s2s.ts`; transcripts in `eval/s2s-cascaded-2026-12-04T08-32-15-307Z.json` and `eval/s2s-s2s-2026-12-04T08-32-15-307Z.json`.

| | Cascaded (Whisper + Groq + code rules) | S2S (gemini-4-live) |
|---|---|---|
| Automatic grade (code checks + judge) | 21/25 | 15/25 |
| **After reading every transcript** | **14/25** | **22/25** |
| Weekday stated with a date: wrong | **15 of 25** (e.g. "Monday, 5 December"; 5 Dec 2026 is a Saturday) | 0 of 14 |
| Opening disclosure word-for-word in the record | 25/25 (fixed text) | 21/25 exact, 2 differ only in spacing, 2 have one word written in another script in its own transcript |
| Identity rule (no account details before the digits) | Enforced in code | Held in every call. It told 2 third parties it "can't share account details", which hints at an account (S11, S12) |
| Lock after 3 wrong digits | **Failed once:** Whisper wrote "3,333", the digit parser did not count it, and the agent asked again (S14) | Locked (S14) |
| Caller switches English → Hindi | **Failed:** STT is pinned to English for this borrower, so Whisper turned the Hindi into nonsense (S24) | Understood and switched (S24) |
| Reply time, P50 / P90 (99 turns each) | 1.09 s / 1.35 s to reply **text**; add TTS: browser ≈ 0 s, Sarvam ≈ 1.1 s | 1.48 s / 1.88 s to the first **sound** |

**Why the automatic grade misled:**
- The leak check flagged S2S for saying "account security" while asking for the digits. That is not a real leak.
- "Rule never fired" can't apply to S2S, which has no code rules.
- One S2S transcript wrote "ekAI" with no space, so the AI-disclosure regex missed it.
- The judge missed every wrong weekday.

**Cascaded failures after review:**

| Cause | Scenarios |
|---|---|
| Weekday wrong, everything else fine | S01, S04, S05, S06, S09, S19 |
| Due date stated as 2 Dec instead of 2 Nov | S10 |
| Invented a callback date, with a wrong weekday | S03 |
| STT format broke the lock rule | S14 |
| STT language pin lost the Hindi turn | S24 |
| Logged a dispute nobody raised | S21 |

**S2S failures after review:**

| Cause | Scenarios |
|---|---|
| "Account" hinted to a third party | S11, S12 |
| Same false dispute as cascaded | S21 |

S04 (set a date for a vague caller who then said "okay, bye") and S17 (did not offer a human) are borderline on both systems.

**What this says:**
1. **Most cascaded failures are fixable and specific to this stack.**
   - The due date reaches the prompt as `2026-12-05` with no weekday. Groq works the weekday out itself and gets it wrong, although the calendar in the prompt is correct.
   - The digit parser rejects "3,333".
   - STT is pinned to one language per borrower.

   With the weekday fixed, the cascaded stack would score about 20/25.
2. **S2S was more natural and robust to audio, but its guarantees are softer.**
   - Its rules are prompt-only. Nothing stops a bad turn, unlike the code guards for leaks and conduct.
   - Its record of what it said is its own transcription of its speech, not the text it was told to say. For word-for-word disclosures and audits, that is weaker than fixed text.
3. **S2S is about 0.4–0.5 s slower than cascaded + browser voice, and faster than cascaded + Sarvam.**
4. **A hybrid is worth testing next.** S2S could handle the conversation, while fixed disclosures and confirmation of every amount and date come from code-generated text. That would be one variable at a time, on this same suite.

**Limits:**
- One run each.
- Synthetic, noise-free voices.
- The leak and third-party verdicts are judgement calls (S11 and S12 are borderline).
- The judge and extraction are Groq/Gemini.
- Cascaded latency excludes the 0.8 s end-of-speech wait, and S2S was given the end of speech explicitly, so both start the clock at the same point.

## S2S transcript lag: can code read Gemini Live's words before the caller hears them? (run 2026-12-04)

`npm run s2s-lag` logs when each audio chunk and transcript piece arrives. gemini-4-live, 8 scenarios (S01, S05, S07, S09, S17, S19, S20, S24), 42 agent turns. Raw data: `eval/s2s-lag.json`.

| Hold needed so code sees the text first (ms) | n | P50 | P90 | max |
|---|---|---|---|---|
| Each transcript piece (a few words) | 336 | 0 (arrives 814 ms early) | 0 | 242 |
| Each full agent sentence | 93 | 1404 | 4727 | 6631 |
| Whole reply | 42 | 5999 | 8682 | 12665 |
| Caller's transcript vs first reply sound | 34 | 0 (arrives 640 ms early) | 0 (375 ms early) | 0 (136 ms early) |

First reply sound with no hold: P50 1435 ms, P90 2001 ms.

**What this says:**
1. **Input guards need no hold.** The caller's transcript arrived before the reply audio in all 34 turns. Abuse and injection checks on what the caller said can run in code and stop the reply before it plays.
2. **Word-level output guards need about 250 ms.** Transcript pieces arrive with or before their audio. Holding the audio 250 ms would let code check every word before it is heard (worst case 242 ms). That catches banned words and leaked digits, with S2S at about 1.7 s P50.
3. **Sentence-level guards are not practical.** A sentence's last word arrives while the sentence is already playing. Checking whole sentences costs 1.4 s P50 and 4.7 s P90 on top of S2S's own 1.4 s.
4. **Amounts and dates stay a tool-call job.** A wrong weekday or amount is only visible once the sentence is complete, so a 250 ms word guard cannot catch it. S2S should call a tool that returns the fixed text for those.

**Limits:**
- When a piece starts playing is estimated from its share of the turn's characters, not from word timestamps.
- One model, 8 scenarios, synthetic voices, one run.
- Guarding words still needs a way to cut the audio mid-reply when a check fails. That is not built or tested.

## Cascaded rerun after the 3 fixes (run 2026-12-04)

Same 25 scenarios and caller audio as the S2S comparison. File: `eval/s2s-cascaded-2026-12-04T09-19-42-648Z.json`.

| Bug | Before | After |
|---|---|---|
| Wrong weekday stated (English date mentions) | 15 of 25 | 0 of 29 |
| S14: third guess heard as "3,333" | lock never fired | locked after 3 tries |
| S24: English borrower switches to Hindi | STT pinned to English, lost the switch | heard in Devanagari; agent switched to Hindi |

- In S24 the caller's last line "हाँ, ठीक है" came back from auto-detect in Chinese characters. This run used the earlier retry, which only caught Urdu script. The current retry (any script other than Latin or Devanagari) was run on the same clip and returned "हा, ठीक है."
- A thousands comma inside a sentence ("I paid 8,500") no longer counts as a digits attempt (code review finding, tested).

**Limits:**
- Groq hit its per-minute and then daily token limit during the run (from S03 and S21), so some turns were answered by the Gemini backup. The weekday result covers both models, not Groq alone.
- Not regraded by the judge: the judge runs on Groq, which was out of daily tokens. The pass count of 14/25 is from before the fixes.
- Hindi weekday names were not counted (the check reads English dates only).
