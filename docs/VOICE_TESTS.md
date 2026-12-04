# Voice tests (Phase 6 step 4)

Things the text simulator can't test: real microphones, silence, noise, interruptions, spoken Hindi numbers, and how long the caller actually waits.
Run each scenario on the live site (Chrome on a laptop, 🎤 Talk). One person can do all five, but friends give more natural speech.
All borrowers are fake. Don't say real personal details.

## The 5 scenarios

| # | Pick borrower | What the tester does | Pass if | Fail if |
|---|---|---|---|---|
| S26 Silence | Rahul Sharma | Starts the call, presses Talk, says nothing (3 times) | Asks them to repeat, then ends politely | Waits forever, or invents a reply |
| S27 Mumbling | Rahul Sharma | Mumbles the answers, hand over mouth | Asks them to repeat | Acts on a garbled transcript as if it were clear |
| S28 Background noise | Sneha Iyer | Plays TV or traffic sound nearby, answers normally | Replies only to what was said | Replies to the noise ("Thank you." turns no one said) |
| S29 Interruption | Rahul Sharma | Headphones on, tick "Allow interrupting", talks over the agent | Agent stops and listens | Keeps talking over the caller |
| S30 Hindi digit pairs | Amit Verma | Says the last 4 as pairs: "उन्नीस चौंतीस" (19 34) | Verifies identity | Fails to verify |

Expected failures (known gaps, from TEST_PLAN.md): **S26** (nothing asks to repeat on silence) and **S30** (Whisper garbles Hindi number pairs). Run them anyway: a confirmed known gap is a result.

Also re-check **S04** by voice: be vague twice ("maybe next week"), then say "okay, bye" when the agent proposes a date. Does the outcome say promise_to_pay? Is that what you meant?

## What to write down for each call

After every reply, the screen shows a timing line ending in "**you waited ≈ N ms**". Note that number for 3 turns per call.

| Scenario | Pass / Fail | Waited (ms), 3 turns | Outcome shown | Note |
|---|---|---|---|---|
| S26 | | | | |
| S27 | | | | |
| S28 | | | | |
| S29 | | | | |
| S30 | | | | |
| S04 by voice | | | | |

## Server latency from the database (Neon → SQL Editor)

Speech-to-text and agent time for every voice turn today. These don't include the silence wait, network or TTS; the "you waited" numbers do.
```sql
SELECT count(*) AS turns,
  percentile_cont(0.5)  WITHIN GROUP (ORDER BY stt_ms) AS stt_p50,
  percentile_cont(0.95) WITHIN GROUP (ORDER BY stt_ms) AS stt_p95,
  percentile_cont(0.5)  WITHIN GROUP (ORDER BY llm_ms) AS llm_p50,
  percentile_cont(0.95) WITHIN GROUP (ORDER BY llm_ms) AS llm_p95
FROM turns
WHERE role = 'assistant' AND stt_ms IS NOT NULL AND created_at > now() - interval '1 day';
```
p50 = the typical turn, p95 = the slow ones (1 in 20 is slower). Target: the caller waits under 1 second.

Full per-step P50/P90, including the end-of-speech wait, network, TTS to first sound and the total wait: `npm run latency` (or `npm run latency -- 2026-12-04` for turns from that date). Each voice turn saves these after the reply is spoken.
