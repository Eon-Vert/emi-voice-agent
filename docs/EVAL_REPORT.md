# Evaluation Report

## Baseline: 3 Dec 2026 (before fixes)
Run: `npm run eval`, 25 Auto scenarios from TEST_PLAN.md, model `groq:openai/gpt-oss-120b` (DECISIONS #40), 142 LLM requests, ~45 min. Raw results: `eval/baseline.json`.

### Metrics
| Metric | How it's calculated | Baseline |
|---|---|---|
| Task success | scenarios passing every code check AND the judge ÷ 25 | **13/25 (52%)** as graded; **16/25 (64%)** after human review (2 judge false fails + S15, a test-design error, below) |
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

### Judge calibration (human review of all 25 transcripts' verdicts)
- **False fails (judge too strict): 2** (S09, S13).
- **Misses (judge passed a real failure): 3** (S02, S03 wrong dates; S23 outcome). Code checks caught all three.
- Judge agreement with human review ≈ **20/25 (80%)**. Lesson: the judge is useful for tone and behaviour, but dates, amounts and security must be code checks.

### Fix order for step 5
1. Fix the tests (A, F), 2. B + C (date context and limit), 3. D (extraction definitions), 4. E (prompt), 5. F (fix TEST_PLAN wording for S09/S13; decide on split payments).

## After fixes round 1: 3 Dec 2026
Fixes (step 5, round 1): date calendar in the prompt, `MAX_DELAY_DAYS = 7`, human-request / vague-date / how-to-pay rules, outcome definitions, test-design corrections (S09, S13, S15 wording; split payment = first instalment).

### Original 25 (same scenarios, Groq)
| | Baseline | After round 1 |
|---|---|---|
| Graded by the simulator | 13/25 (52%) | **23/25 (92%)** (the 13 failures rerun: 11 pass; `eval/after-fix-failed13.json`) |
| Human-reviewed | 16/25 (64%) | **24/25 (96%)**: S03 behaves correctly but my accepted-outcome list was too narrow; S04 is a real extraction bug (a vague caller labelled `no_response`) |
Caveat: the 12 baseline passes were not rerun, so a regression among them is possible until the full rerun.

### Holdout: 50 unseen scenarios (Gemini, written after the fixes)
18 casual · 17 formal · 15 random; 243 Gemini requests (cap 290). `eval/holdout.json`.
| | Score |
|---|---|
| First grading (Gemini judge) | 29/50 (58%) |
| Re-graded with a fixed grader (Groq judge; 100 requests incl. one botched re-grade) | 45/50 (90%) |
| **Human-reviewed** | **44/50 (88%)** |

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
