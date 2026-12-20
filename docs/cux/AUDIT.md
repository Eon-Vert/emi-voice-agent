# Conversation design audit

Written 4 Dec 2026. Step 2 of `RESEARCH_PLAN.md`. The agent is scored against the 10 principles in `DESK_RESEARCH.md` (P1–P10).

## Data

- **Fixed lines and prompt:** `src/lib/agent.ts` (opening, identity, wrong digits, lock, abuse, manipulation, safe reply) and `buildSystemPrompt`.
- **Saved calls:** 43. 26 have at least one caller line; 17 stop after the opening. I can't tell whether those 17 are real hang-ups or my own test clicks, so I don't count them as evidence.
- **Ratings:** 10, average 3.1 / 5 (eight 3s, one 2, two 4s). One comment: "nothing". The ratings say "OK, not good". They don't say why.
- Call numbers (#n) are the call's place in the database, oldest first. Calls #1–#10 are from before the fixed opening and the current prompt; I use them only where the problem is still in today's code.

## Summary

| ID | Principle | Score | Main evidence |
|---|---|---|---|
| P1 | Say who, and why, before you ask | ✗ | 11 of 26 callers asked "who is this?" or "what do you want?" first. The agent asked for digits with no reason in 9 of the 11. |
| P2 | Give a way to check the caller | ✗ | 4 callers said "scam" or refused. The agent said "trust me" or asked again. |
| P3 | Rephrase, don't repeat | ✗ | #4: same question 4 times. #39: date question 5 times. Silence: the agent says nothing. |
| P4 | Three errors, then a way out | ~ | Lock after 3. The lock line gives no number or callback. |
| P5 | Confirm amounts and dates | ✓ | Promises are said back with weekday and amount (#15, #21, #39). |
| P6 | Short turns | ✗ | AI replies: 27 words at P50, 48 at P90, max 63. The reminder turn holds 5 facts. |
| P7 | Fill or cut the wait | ✗ | 2.4 s P50, 4.7 s P90, no filler. A caller asked "Why were you taking so long?" (#42). |
| P8 | Hardship path | ~ | Empathy is there. The callback promise ("restructuring team within 48 hours") is in **our prompt**, with no team or process behind it. |
| P9 | No pressure | ~ | No threats. But: "your answer is important to us" after 4 asks (#39); "I understand you are busy, but I just need..." (#10). |
| P10 | Clear close | ✗ | 2 reminder turns end with no question, and the call stops there (#14, #40). Vague closes: "someone will contact you soon" (#42). |

✓ meets, ~ partly, ✗ does not meet.

## Issues by severity

**High** = the caller may stop the call or lose trust. **Medium** = the call works but feels wrong. **Low** = polish.

### H1. The agent asks for digits but never says why it calls (P1, P2)

- The opening says who (AI, Lumen Finance) but not why. Then it asks for the last 4 digits of the phone number.
- 11 of 26 callers asked who or why first: "Yes, you are. What do you want?" (#22, #33, #36), "आप कौन हैं" (#35).
- The rule "no loan details before identity" is right (RBI, third parties). But the agent can still give a **reason** without the debt: "I have an update about your account with Lumen Finance. First I need to check it's you."
- Pushback: "kya pata tu ek scammer ho?" (#1), "I'm gonna catch you here" (#2), "What will I get if I tell you the four digits?" (#38), "How do I know that you are not a scammer?" (#33).
- The agent's answers: "main Lumen Finance se hi baat kar rahi hoon" (trust me), or the same question again. Only once (#33) it said "check the Lumen Finance app", and then it read out the loan ID again, which does not prove anything.
- In India, with 4,168 crore spam calls a year, "give me your digits" from an unknown caller sounds like a scam.

### H2. The agent's name is a celebrity name (P1)

- The agent says "this is Lebron James". In #9 the caller answered "i am lebron james, what do you want" and the call went off track.
- A famous name on a loan call sounds like a prank, and a prank sounds like a scam. A plain first name (e.g. "Asha") fits better.

### H3. The reminder turn is too long and sometimes has no question (P6, P10)

- The first turn after identity holds 5 facts: product, loan ID, amount, due date, status. Example (#39): "आपका Consumer durable loan (Loan ID CD‑30789) का EMI ₹2,100 था, जिसका नियत तिथि 2 Nov 2026 था और अब यह 30 दिन देर से बकाया है…"
- A loan ID read aloud ("PL-10021") is hard to hear and the caller does not need it.
- In #14 and #40 the turn ended with no question ("…due tomorrow, Saturday, 5 December, 2026."). Both calls stopped there. The caller did not know it was their turn.
- AI replies are 27 words at P50. At about 150 words a minute, that is about 11 s of speech, after a 2.4 s wait.

### H4. Repair repeats the same question (P3)

- #4 (old code, same pattern today): the caller tried the digits 4 times; the agent asked the same question 4 times with small word changes.
- #38: "May I have the last four digits…" 4 times while the caller joked.
- #39: the agent asked for "one exact date" 5 times. The caller had said "ठीक है भाय मैं पैसे दे दोगा" (OK, I'll pay). The fixed rule ("ask for one exact day; if still vague, propose a day") ran again and again.
- Today's fixed wrong-digits line is good ("one digit at a time"). It is the same line every time, so a second miss sounds like a loop.
- **No-input:** if speech-to-text gets no words, the browser listens again in silence (`Chat.tsx:102`). The caller hears nothing and does not know if the agent heard them.

### M1. The hardship promise has nothing behind it (P8, P10)

- The prompt says: "a specialist from the restructuring team will call back within 48 hours". No such team, time or task exists in the system.
- **Correction to `case_study_Skit.md` §7:** Gemini Live did not invent this promise; it followed our prompt. The cascaded agent says the same (#34: "रीस्ट्रक्चरिंग टीम का कोई स्पेशलिस्ट").
- #42: "I won't be making the payment. Ever." was treated as hardship, but the caller gave no reason. Refusal and hardship need different paths.

### M2. The persona changes gender in Hindi (P1)

- Fixed lines are feminine: "main samajhti hoon", "kar paayi", "madad karna chahti hoon".
- AI replies are often masculine: "samajh gaya" (#19, #31, #39), "kar raha hoon" (#35, #37), "update kar deta hoon" (#34).
- A voice that changes gender mid-call sounds like two people. The prompt does not set a gender.

### M3. Pressure in the date loop (P9)

- #39: "आपका उत्तर हमारे लिये जरूरी है" (your answer is important to us) and "आपका स्पष्ट उत्तर हमें आगे की प्रक्रिया में मदद करेगा" after 4 asks. This is not a threat, but it is pressure.
- #10: "I understand you are busy, sir, but I just need you to confirm…"
- There is no limit on how many times the agent asks for a date.

### M4. The wait (P7)

- 2.4 s P50 and 4.7 s P90 (from `case_study_Skit.md` §6), against about 0.2 s between people.
- No filler, and nothing tells the caller the agent is working (the screen shows a state, a phone call would not).

### M5. The abuse guard misses speech-to-text spellings (P9)

- #37: "बेहन चुट" and "बहन के लोड़े" were not matched by the abuse list, so the warning never played. The AI said goodbye on its own.
- The list matches standard spellings; Whisper writes words with spaces and other spellings.

### L1. Language slips

- #42: the opening reply was in Portuguese (fixed since: speech-to-text now detects the language).
- #19: one reply mixed Roman Hinglish and Devanagari Hindi.
- #31: the caller spoke Tamil; the agent took it as a third party. There is no "which language do you prefer?" line.

### L2. Paid claims are taken at face value

- #36: "I have already made the payment." → "I'll note that the Rs 8,500 EMI has been paid." The prompt says to raise a dispute only if our records disagree, but the agent can't see payments. The close should say what happens: "We'll check this and update you by SMS."

## What works

- The fixed opening: AI, lender and recording, every time (since #11).
- Third-party handling: no debt words to the wrong person (#10, #19, #37).
- Promise confirmation with weekday and amount (#15, #21, #39).
- "No, don't call me" was respected (#34).
- The language switch when the caller asked for English (#31).

## Moments to redesign (step 3)

| Moment | Issues | Change |
|---|---|---|
| Opening and identity | H1, H2, M2 | A plain name; say there is an account update before the digits; a way to check ("call the number in your app"); one gender |
| Repair | H4 | A different line for the second miss; a line for silence ("Are you there?") |
| Reminder | H3 | Amount, date, one question. No loan ID unless asked |
| Date and hardship | M1, M3 | At most 2 asks for a date, then offer a callback; hardship ≠ refusal; no invented team or time |
| Closing | H3, L2, M1 | Always say what was agreed and what happens next |

Not in the redesign: M4 (latency, an engineering task) and M5 (abuse spellings, a guard fix). They are listed for the case study.

## Limits

- I scored the calls; Sevin should check the scores.
- 26 calls with speech is a small sample, and they are test calls, not real borrowers.
- Old calls (#1–#10) use earlier code. I used them only where today's code has the same problem.
