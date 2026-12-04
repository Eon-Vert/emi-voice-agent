# Case study: an AI voice agent for EMI reminders

Sevin Vincent · Product Analyst application, Aria Vox · December 2026
Live demo: https://emi-voiceagent.vercel.app (password on request) · Written in ASD-STE100 Simplified Technical English.

## 1. Summary

I built an AI voice agent that calls borrowers about a due EMI, in English, Hindi and Hinglish. I built it from zero for ₹0, with free tiers only. Each call saves an outcome, a promised date and amount, and a transcript.

| Measure | Result |
|---|---|
| Task success, 25 test scenarios | 52% → 96% after two fix rounds |
| Task success, 50 new scenarios | 88% |
| Compliance violations | 0 |
| Cost for each call (paid prices, Indian voice) | ₹1.66 |

Main finding: the same 50 calls got 58% or 88%, because of the information that the AI judge had. Thus, I measure the grader too (section 6).

## 2. Problem and users

Lenders in India make millions of EMI reminder calls each month. Human calls cost money, the quality changes from agent to agent, and one bad call can break an RBI rule.

Three types of person can answer the call:

| Person | Success for this person |
|---|---|
| Borrower | Gets a clear reminder, agrees to a date or asks for help. Hears no threats. |
| Third party (family, wrong number) | Hears nothing about the loan. The call ends politely. |
| Borrower in hardship (illness, job loss, death in the family) | Gets empathy, no pressure, and a callback from a human. |

Success for the lender: a promise to pay with an exact date and amount, saved as data.

## 3. Scope

**In scope:**
- 5 mock borrowers (no real data), English, Hindi and Hinglish.
- 10 conversation flows: agrees, later date, cannot pay, dispute, wrong number, hardship, abuse, "are you a robot?", manipulation, silence.
- Voice in the browser, one turn at a time. The caller speaks, then the agent speaks.
- An admin page for borrowers, outcomes and transcripts.
- A simple interface: one action on each screen, with text in ASD-STE100.

**Out of scope, and why:**
- Real phone calls. These need a lender's 1600 number, KYC and DLT registration.
- Real-time streaming. This needs a server that is always on, and paid credits.

**Upgrade path:** a better Indian voice (Sarvam Bulbul) is available now behind a second password, because it uses paid credits.

## 4. Key product decisions

| Decision | Alternative that I did not use | Trade-off |
|---|---|---|
| Code, not the AI, checks the identity of the caller. Before the check, the prompt has no loan data. | Let the AI decide from its instructions | The AI cannot tell what it does not know. Four digits of a phone number is a weak check. Real lenders add date of birth or an OTP. |
| A fixed opening line in code: "AI assistant + lender name + this call is recorded" | Let the AI write the opening | The disclosure is always correct, but the opening sounds less natural. |
| Word lists check each reply for threats, shame, loan waivers and sales. Each list has unit tests. | A second AI call that judges each reply | Free and fast. The lists can miss a paraphrase and can block a good reply. |
| Gemini first, Groq as a backup if Gemini fails | One provider with retries | The call continues if one provider fails. The two models can give different words. |

## 5. Compliance by design

| Rule | Source | Where the product applies it |
|---|---|---|
| Talk about the debt only with the borrower | RBI conduct directions, 2026 | Identity check in code, plus a check that stops loan words before the identity is correct |
| No threats, abuse or humiliation | RBI conduct directions | Word-list guard on each agent reply. One warning to an abusive caller, then the call ends. |
| Calls only from 08:00 to 19:00, no excessive calls | RBI conduct directions | Call-policy check (3 calls each day, 10 each week). Demo mode shows the result but does not stop the call. |
| Tell the borrower that the call is recorded | RBI directions, para 100P | Fixed opening line |
| Service calls from a 1600 number on DLT | RBI and TRAI, 2025 | Not applicable on the web. This is a setting in the phone adapter. |
| Delete data when the purpose ends | DPDP Act 2023 and Rules 2025 | Privacy notice and a 180-day deletion script |

## 6. Evaluation

**Method.** A script sends written caller lines through the real agent code. Code checks examine dates, amounts and security. An AI judge examines tone and behaviour. Then I read each verdict myself.

**Metrics:** task success, outcome accuracy, date and amount accuracy, compliance violations, handoff accuracy, latency and cost for each call.

| Test set | Baseline | After fix round 1 | After fix round 2 |
|---|---|---|---|
| 25 original scenarios, after my review | 16/25 (64%) | 24/25 (96%) | 24/25 (96%) |
| 25 original scenarios, judge only | 13/25 (52%) | 23/25 (92%) | 23/25 (92%) |
| 50 new scenarios, after my review | — | 44/50 (88%) | — |
| Compliance violations | 0 | 0 | 0 |

**What the failures showed.** 12 failures came from 6 causes. For example, the agent did not know today's date, so "tomorrow" became a date in the past. The extraction step had no definition for "third party". I repaired the causes, not the single scenarios.

**The grader is also a product.** The AI judge passed 3 calls with wrong dates. The code checks found them. On the 50 new scenarios, the judge first gave 58%. The judge did not know where the code had confirmed the identity. When I gave the judge this information, the score was 88%. My rule now: AI judges examine tone. Code examines dates, amounts and security.

**When I stopped.** One failure (S04) was left. The caller said "Okay, bye" after the agent proposed a date. The agent recorded a promise. "Okay" can mean yes or can mean goodbye. This is a decision for the product, not a bug. If I tune the prompt for this one case, I can overfit. I will examine it in the voice tests.

## 7. Cost and observability

**Cost for each call** (paid list prices, measured over real calls):

| Part | Current setup | Production voice (Sarvam) |
|---|---|---|
| AI (Gemini) | ₹0.13 | ₹0.13 |
| Speech-to-text | ₹0.11 | ₹0.09 |
| Voice | ₹0 (browser) | ₹1.45 |
| **Total** | **₹0.24** | **₹1.66** |

- The voice is approximately 87% of the cost. The AI is less than 10%.
- At 100,000 calls each month, the total is approximately ₹1.7 for each call, with hosting and database.
- Levers: short replies, a cheaper voice model, prompt caching. I will use a cheaper AI model only if the test set shows the same task success.

**Observability now:**
- Each call saves its transcript, outcome, summary and sentiment in the database.
- Each turn saves the decision, the model and the time for speech-to-text and for the AI.
- The admin page shows each call in full.
- A health check examines the database, Gemini and Groq. It also shows a warning when usage reaches 80% of a cap.

**Observability in production (to add):** latency for each step, a daily dashboard for success rate and backup-model rate, and alerts when these numbers change.

## 8. Next steps

**To build:**
1. Streaming in the browser: the first sound in less than 1 second, and the caller can interrupt the agent.
2. One real phone call to my own phone with Plivo (approximately ₹4.2 for each 3-minute call).
3. Production with a lender: their 1600 number, KYC, DLT records and a human callback team.

The agent logic, the guards and the compliance rules stay the same at each stage.

**To measure in production:**

| Metric | Why |
|---|---|
| Promise-to-pay rate, and the percentage of promises kept | The real business result. A promise that the borrower does not keep has no value. |
| Handoff rate and handoff reason | Shows the load on the human team, and gaps in the agent |
| Complaints and compliance flags for each 1,000 calls | The risk measure for the lender |

## 9. Limits and work that is not complete

- **Voice test results: TBD.** The 5 voice scenarios (silence, mumbling, noise, interruption, Hindi number pairs) are ready in `docs/VOICE_TESTS.md`.
- **Real latency (median / worst case): TBD.** Earlier measurement: approximately 2.4 seconds from the end of speech to the first sound.
- Known gaps: Whisper does not understand Hindi number pairs, and nothing asks the caller to repeat after silence.
- The test callers follow a script, so they are more regular than real callers.
- The 50 new scenarios are not new after fix round 2. The voice tests are the honest final check.

## 10. What I learned

- Put safety rules in code, not only in the prompt. The prompt makes the agent helpful. The code makes the agent safe.
- Measure the grader. An AI judge that is too easy hides bugs. An AI judge without context fails good calls.
- Know when to stop. Some failures are product decisions, not bugs.
