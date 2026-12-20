# Case study content for Figma frames

One block = one frame. Each frame has a headline, 2–3 lines of body text, one big number or quote, and a suggested visual. Every number is from `case_study_Skit.md`, `EVAL_REPORT.md` or `docs/cux/AUDIT.md`. This version has the corrected 48-hour claim.

---

## Frame 1: Cover

**Headline:** An AI voice agent for EMI reminders that doesn't break RBI rules

**Sub:** Personal project · 2026 · English, Hindi, Hinglish · Built for ₹0

**Visual:** Screenshot of the call screen mid-call.

---

## Frame 2: The problem

**Headline:** One bad call can break the law

**Body:** Lenders in India make millions of EMI reminder calls each month. An AI agent can make them cheaply, but a single threat, a leak to a family member or a wrong date can break an RBI rule.

**Big line:** The bar is not "sounds good". It is "never breaks a rule, and records the right result."

---

## Frame 3: Who picks up the phone

**Headline:** Three people can answer, and each needs something different

| Person | Success for them |
|---|---|
| Borrower | A clear reminder, then a date and amount, or a way to get help |
| Family member or wrong number | Hears nothing about the loan |
| Borrower in hardship | Empathy, no pressure, a human callback |

**Visual:** Three simple cards side by side.

---

## Frame 4: The key idea

**Headline:** The model talks. Code owns everything that must be exact.

**Body:** Before identity is checked, the model has no loan data, so it can't leak it. The opening disclosure is fixed text. Code checks every reply for threats, shaming and waivers, and swaps in a safe line if one gets through.

**Big line:** The model can't leak what it doesn't know.

**Visual:** A circle (LLM) inside a square frame (code), with labels on the frame: identity check, fixed opening, lock, abuse guard, conduct guard, calendar.

---

## Frame 5: How it works

**Headline:** Voice in, voice out, in under 2.5 seconds at the median

**Flow:** Caller speaks → voice activity detection → Groq Whisper (speech to text) → code guards → Groq gpt-oss-120b (Gemini as backup) → code guards → browser voice or Sarvam → caller hears the reply

**Footnote:** Every turn is saved with the rule that made the reply, the model and the time for each step.

**Visual:** A horizontal pipeline diagram, with the guard steps in a different color.

---

## Frame 6: How I test it

**Headline:** 75 scripted calls, graded twice

**Body:** A script plays a caller through the real agent code: 25 scenarios I used to fix the agent, and 50 new scenarios written after the fixes. Code checks dates, amounts, leaks and the record. An LLM judge checks tone and empathy.

**Big number:** 0 compliance violations

---

## Frame 7: Can I trust the AI grader?

**Headline:** Not alone. It agreed with me on only 63% of calls.

**Body:** I labelled all 75 calls by hand and compared. The judge missed 13 real failures, mostly wrong dates. It also failed 15 good calls, mostly because of one grader bug.

| | Agrees with my labels |
|---|---|
| LLM judge alone | 63% |
| Code checks + judge | 71% |

**Big line:** My rule: the judge checks tone. Code checks dates, amounts, records and security.

---

## Frame 8: The bug only a human found

**Headline:** 12 digits passed a 4-digit check

**Body:** The agent asked for the last 4 digits. The caller said "1111 2222 4521", and the check passed because the number ended correctly. The AI judge passed it too. I caught it in my labels, and the fix now requires exactly 4 digits or a full mobile number.

**Visual:** The transcript line, with "1111 2222" struck through.

---

## Frame 9: Phone-line audio

**Headline:** 8 kHz phone audio is fine for English. Hindi is the weak spot.

| Audio | English entities correct | Hindi entities correct |
|---|---|---|
| 16 kHz | 97% | 83% |
| 8 kHz phone | 99% | 79% |

**Body:** Digits said as Hindi pairs ("सतहत्तर अट्ठासी" = 77 88) failed every time. "26 November" became "24 November". A wrong date that sounds right is the worst error, so the agent repeats every date and amount back to the caller.

---

## Frame 10: How long the caller waits

**Headline:** From 5.3 seconds to 2.4

| Step | P50 | P90 |
|---|---|---|
| End-of-speech wait | 0.80 s | 0.80 s |
| Speech to text | 0.36 s | 0.69 s |
| LLM | 0.57 s | 0.98 s |
| Network and server | 0.43 s | 0.60 s |
| Voice to first sound | 0.01 s | 1.55 s |
| **Caller waits** | **2.4 s** | **4.7 s** |

**Body:** Two fixes: Groq became the main model, and Sarvam now speaks one sentence while it makes the next. The next lever is the 0.8 s end-of-speech wait.

**Visual:** A stacked bar for before and after.

---

## Frame 11: Should I switch to speech-to-speech?

**Headline:** The automatic grade said yes. Reading the transcripts said no.

| | Cascaded | Speech-to-speech (Gemini Live) |
|---|---|---|
| Automatic grade | 21/25 | 15/25 |
| After I read every transcript | 14/25 | 22/25 |
| Disclosure word for word | 25/25 | 21/25 |

**Body:** The grader was built for the cascaded stack, so it ranked the two the wrong way round. The cascaded failures were in the frame, not the model: a date with no weekday, a comma in "3,333", and a fixed language setting. After three small fixes, those failures went away.

---

## Frame 12: The decision

**Headline:** Cascaded stays the default. Speech-to-speech is an opt-in.

**Body:** I built a hybrid: code checks identity, then Gemini Live carries on the call. The browser gets a one-use token with the prompt locked in. Code still checks both transcripts, holding each reply back 250 ms so a bad word can be cut before the caller hears it.

**Big line:** On its first real call, the speech-to-speech model made a callback promise. It came from my own prompt, and no team stood behind it. That is a design bug, not a model bug.

---

## Frame 13: Does the call feel right?

**Headline:** Correct isn't the same as good

**Body:** In-app ratings averaged 3.1 out of 5. I audited 26 saved test calls against 10 conversation design principles from published guidance.

**Findings:**
- 11 of 26 callers asked "who is this?" or "what do you want?" first. The agent asked for their digits without saying why.
- 4 callers said it sounded like a scam.
- The agent's name, "Lebron James", sounded like a prank.
- The reminder turn packed 5 facts into one sentence, and twice it ended with no question, so the caller didn't know it was their turn.

**Big line:** "How do I know that you are not a scammer?"

---

## Frame 14: Go-live bar

**Headline:** Safe, but not ready to launch

| Gate | Bar | Now |
|---|---|---|
| Compliance violations | 0 | 0 ✓ |
| Task success, new scenarios | ≥ 90% | 84% |
| Hindi amounts and dates at 8 kHz | ≥ 98% | 79% |
| Caller wait P50 / P90 | ≤ 1.5 s / 3 s | 2.4 s / 4.7 s |

**Body:** Setting the bar is the product decision. The gaps are Hindi numbers and latency.

---

## Frame 15: What I learned

1. **Measure the grader before you trust its score.** Mine put two architectures in the wrong order.
2. **Most bugs live in the frame around the model.** A missing weekday, a comma and a language setting caused most failures.
3. **A new model earns its place on your test set, not in a demo.**
4. **A correct call can still feel wrong.** Trust has to be designed, not just enforced.

---

## Frame 16: Try it

**Headline:** Call the agent yourself

**Body:** Pick a mock borrower, press Call me, and talk. English, Hindi or Hinglish. Mock data only.

**Link:** emi-voiceagent.vercel.app
