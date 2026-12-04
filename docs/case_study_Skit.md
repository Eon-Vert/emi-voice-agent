# Case study: evaluating and shipping an AI voice agent for EMI reminders

Sevin Vincent · Senior PM, Agentic AI application, Skit.ai · December 2026

Live demo: https://emi-voiceagent.vercel.app (open to all; the Sarvam voice needs a password, on request) · Written in ASD-STE100 Simplified Technical English.

## 1. Summary

I built an AI voice agent that calls borrowers about a due EMI, in English, Hindi and Hinglish. I built it from zero for ₹0, with free tiers only. This case study is about how I decide if the agent is good enough: the eval system, the speech checks, latency, and when a new model architecture earns its place.

| Question | Answer, with evidence |
|---|---|
| Can I trust the LLM judge? | Not alone. It agrees with human labels on 47/75 calls (63%). Code checks plus the judge agree on 53/75 (71%). |
| Does 8 kHz phone audio break speech-to-text? | Not for English (99% of amounts, dates and digits correct). Hindi is the weak spot at any bandwidth (79–83%). |
| How long does the caller wait? | P50 2.4 s, P90 4.7 s (34 voice turns). Was P50 5.3 s, P90 9.1 s before two fixes. |
| Speech-to-speech or cascaded? | Cascaded stays the default. Speech-to-speech is an opt-in hybrid behind a switch. |

Main finding: most quality problems were not in the model. They were in the frame around it: a date with no weekday in the prompt, a comma in a transcript, a language setting, and a grader that did not know the context.

## 2. Problem and users

Lenders in India make millions of EMI reminder calls each month. Three types of person can answer:

| Person | Success for this person |
|---|---|
| Borrower | A clear reminder, then a promise with an exact date and amount, or a request for help. No threats. |
| Third party (family, wrong number) | Hears nothing about the loan. |
| Borrower in hardship | Empathy, no pressure, and a callback from a human. |

One bad call can break an RBI rule. So the bar is not "sounds good". The bar is "never breaks a rule, and records the right result".

## 3. Architecture: a deterministic frame around the model

The LLM writes the conversation. Code owns everything that must be exact or safe.

| Owned by code | Why not the LLM |
|---|---|
| Identity check (last 4 digits). Before it passes, the prompt has no loan data. | The model cannot leak what it does not know. |
| Opening line: "AI assistant, lender name, this call is recorded" | The disclosure must be word for word. |
| Lock after 3 wrong attempts. Warning, then hang-up, for abuse. Refusal of prompt injection. | Fixed text, no model judgement. |
| Leak and conduct guards on each reply (threats, shaming, waivers, upsell) | A blocked reply is replaced with a fixed safe line. |
| Calendar in the prompt, with weekdays | The model was wrong about weekdays when it had to work them out (section 7). |

**Stack:** browser voice activity detection (VAD), Groq Whisper speech-to-text, Groq gpt-oss-120b with Gemini as backup, then the browser voice or Sarvam Bulbul. Each turn is saved with the rule that made the reply, the model and the time for each step.

## 4. The eval system

**Simulation.** A script sends scripted caller lines through the real agent code: 25 scenarios that I used to fix the agent, and 50 unseen scenarios that I wrote after the fixes. A separate run speaks 25 scenarios as audio, so speech-to-text is in the loop.

**Grading in two layers:**
1. Code checks: dates against the calendar, amounts, the rule that should fire, leaks before identity, the outcome schema.
2. An LLM judge: tone, empathy, and whether the agent did the right thing.

**Judge calibration against human labels.** Claude drafted a label for each of the 75 conversations, with a reason. I reviewed every label: I kept 74 and changed 1 (S15).

| | Agrees with human labels |
|---|---|
| LLM judge alone | 47/75 (63%) |
| Code checks + judge | 53/75 (71%) |

- The judge missed 13 real failures, mostly wrong dates and wrong records. The code checks find these.
- The judge failed 15 good calls. Most of these came from one grader bug: the judge did not know that code had already confirmed the identity. With that context, the automatic grade on the same 50 calls went from 58% to 90%.
- My rule: **the judge examines tone. Code examines dates, amounts, records and security.** A judge score is not reported without its agreement rate.

**The human review found a real bug.** In S15 the agent asked for 4 digits. The caller said "1111 2222 4521" and passed, because the 12 digits ended correctly. The judge passed this call. I changed it to a fail. The fix: the answer must be exactly 4 digits or a full mobile number. A test now covers it.

**Human-labelled results:** 12/25 on the 25 scenarios before the fixes, and 42/50 (84%) on the 50 unseen scenarios. Compliance violations: 0.

## 5. Speech: 8 kHz phone audio

I have no telephony account, so I simulated the phone line: 300–3400 Hz band, 8 kHz, G.711 μ-law. 20 caller lines with amounts, dates and digits, 64 clips with 5 voices, each at 16 kHz and at 8 kHz.

| Audio | English entities | Hindi entities | WER English | WER Hindi |
|---|---|---|---|---|
| 16 kHz | 74/76 (97%) | 20/24 (83%) | 7.9% | 30.7% |
| 8 kHz phone | 75/76 (99%) | 19/24 (79%) | 6.5% | 36.8% |

- Entity accuracy is the metric that matters. Hindi WER is high because of spelling variants that do not change the meaning.
- Real errors: digits said in Hindi pairs ("सतहत्तर अट्ठासी" = 77 88) failed 4 of 4 times. परसों (day after tomorrow) was garbled 4 of 4 times. 26 November became **24** November, only at 8 kHz.
- A wrong date that sounds correct is the worst error. So the agent must confirm every amount and date back to the caller before it records them.

## 6. Latency, P50 and P90 for each step

The browser reports its timings for each voice turn, and the server saves them. 34 turns:

| Step | P50 | P90 |
|---|---|---|
| End-of-speech wait (VAD) | 0.80 s | 0.80 s |
| Speech-to-text | 0.36 s | 0.69 s |
| LLM | 0.57 s | 0.98 s |
| Network and server | 0.43 s | 0.60 s |
| Voice to first sound | 0.01 s | 1.55 s |
| **Caller waits** | **2.4 s** | **4.7 s** |

- **Before:** P50 5.3 s, P90 9.1 s. The first 14 turns showed two slow steps. Gemini on the free tier took 3.2 s at P50. Sarvam made the full reply before it played.
- **Fixes:** Groq became the primary LLM (0.68 s vs 1.2 s at P50 on the same prompt), with a 60 s skip after a rate-limit error. Sarvam now plays one sentence while it makes the next.
- **By voice:** browser voice P50 2.2 s, P90 3.0 s. Sarvam P50 4.0 s, P90 4.9 s.
- **Next:** the 0.8 s end-of-speech wait is now the largest fixed cost. Streaming speech-to-text and a shorter wait for complete sentences are the next levers.
- **Barge-in:** the caller can interrupt the agent. It is an option, with the text "Use this only if you have headphones", because on speakers the agent hears itself.

## 7. When does a new model earn its place? Speech-to-speech vs cascaded

I ran Gemini Live (speech-to-speech, S2S) and the cascaded stack on the same 25 scenarios, with the same caller audio.

| | Cascaded | S2S (Gemini Live) |
|---|---|---|
| Automatic grade | 21/25 | 15/25 |
| After I read every transcript | 14/25 | 22/25 |
| Wrong weekday with a date | 15 of 25 | 0 of 14 |
| Opening disclosure word for word | 25/25 | 21/25 |
| Time to reply, P50 / P90 | 1.09 / 1.35 s to text, plus the voice | 1.48 / 1.88 s to first sound |

**The automatic grade said the opposite of the truth.** Its leak and rule checks were made for the cascaded stack, and the judge missed every wrong weekday. I only found this because I read the transcripts.

**The cascaded failures were in the frame, not the model:**
- The prompt gave the due date as "2026-12-05" with no weekday. The model guessed it wrong.
- Whisper wrote "3333" as "3,333". The digit parser did not count it, so the identity lock did not fire.
- Speech-to-text was fixed to one language for each borrower, so a switch to Hindi was lost.

After the three fixes, a rerun on the same audio: wrong weekdays 0 of 29, the lock fires, and the Hindi switch works. The full regrade is not done yet (section 9).

**Can code still guard S2S?** I measured when Gemini Live's transcripts arrive compared to its audio (42 turns):
- The caller's transcript arrives before the reply audio in all 34 turns with caller speech (P50 0.64 s before). Abuse checks on the caller need no delay.
- Each piece of the agent's transcript arrives no later than 0.24 s after its audio starts. A 0.25 s hold lets code check each word before the caller hears it.
- A full sentence arrives up to 4.7 s (P90) after it starts to play. Code cannot check whole sentences in time.

**Decision.** Cascaded stays the default. S2S keeps its rules only in the prompt, and its record is its own transcript, not fixed text. I built a **hybrid** as an opt-in switch: code checks identity, then Gemini Live continues the call. The browser gets a one-use token with the prompt locked in, only after code has verified the caller. Code guards both transcripts, with the 0.25 s hold.

**The first real hybrid call** worked from end to end and recorded the right result. It also showed two problems:
- Speech-to-text heard "Yes, speaking" as Portuguese. Fixed.
- Gemini Live promised "a specialist from our restructuring team will call you within 48 hours". The team and the time are invented. No guard covers promises yet.

This is why amounts, dates and promises must come from tool calls with fixed text before S2S can be the default.

## 8. Go-live bar (proposal)

| Gate | Bar | Now |
|---|---|---|
| Compliance violations, full suite | 0 | 0 — met |
| Task success, unseen scenarios, human-labelled | ≥ 90% | 84% — not met |
| Amounts and dates correct at 8 kHz | ≥ 98%, or confirmed back to the caller | English 99%, Hindi 79% — not met for Hindi |
| Caller wait | P50 ≤ 1.5 s, P90 ≤ 3 s | 2.4 s / 4.7 s — not met |
| Judge used alone | Only for a metric where it agrees with humans ≥ 90% | 63% — judge used only with code checks |
| Voice tests (silence, mumbling, noise, interruption, Hindi number pairs) | 5/5 | TBD |

The bar is the product decision. Today the agent is safe (0 violations) but not ready to go live: Hindi numbers and latency are the gaps.

## 9. Limits and work that is not complete

- **Voice tests: TBD.** The 5 scenarios are in `docs/VOICE_TESTS.md`.
- **Regrade after the three fixes: TBD.** The weekday, lock and language results are checked by hand. The full suite is not graded again yet.
- All test audio is synthetic, with no noise and no real phone network. Real calls will score lower.
- 34 latency turns is a small sample. P90 depends on the slowest 3 or 4 turns.
- In the hybrid, the browser runs the guards. A phone deployment would bridge the audio on the server.

## 10. What I learned

- **Measure the grader before you trust its score.** My automatic grade put the two architectures in the wrong order. Human labels and transcript reading found it.
- **Most bugs live in the frame around the model.** A missing weekday, a comma and a language setting caused most cascaded failures.
- **A new model earns its place on your test set, not on a demo.** S2S sounded better and won on audio. It also invented a promise on its first real call. It became an option, with its limits measured, not the default.
