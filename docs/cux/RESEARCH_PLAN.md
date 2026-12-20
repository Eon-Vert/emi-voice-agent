# CUX plan: a conversation design case study for the EMI voice agent

Plan written 4 Dec 2026, for a general portfolio. This is a **design audit and redesign**, checked with data and 1–2 real testers. It is not a user research study.

## 1. Why

The evals (EVAL_REPORT.md) show whether the agent is **correct**: right outcome, right date, no rule broken. They don't show whether the call **feels right**. Early signs that it may not:

- Average in-app score: 3.1 / 5 (10 ratings, 1 comment).
- In the first speech-to-speech call, the caller asked "Why were you taking so long to answer?"
- The first line of that call was misheard as Portuguese, and the agent answered in Portuguese.

## 2. Design questions

| # | Question |
|---|---|
| Q1 | Trust: do callers understand who is calling and why? The call asks for 4 digits before it says why it is calling. |
| Q2 | Repair: when the agent mishears, does the caller know what to do, and does the call recover? |
| Q3 | Pace: does turn-taking feel natural? The caller waits 2.4 s at P50 and 4.7 s at P90. |
| Q4 | Care: does the agent handle job loss, disputes, family members and abuse with care? |
| Q5 | Closure: does the caller end the call knowing what happens next? |

## 3. Steps

| Step | Output | Who |
|---|---|---|
| 1. Desk research | `docs/cux/DESK_RESEARCH.md`: design principles from published guidance and turn-taking research; RBI rules as constraints; a teardown of 2–3 public collection or reminder voice bot demos | Claude |
| 2. Audit | `docs/cux/AUDIT.md`: each fixed line, the prompt and real transcripts scored against the principles; issues rated by severity, with evidence from the 43 saved calls and 10 ratings | Claude, checked by Sevin |
| 3. Redesign | Before/after for the key moments (opening, identity, repair, hardship, closing), built into the agent | Claude writes, Sevin reviews |
| 4. Safety check | The existing eval suite runs again: the redesign must not break a rule | Claude |
| 5. Real testers | 1–2 people try the redesigned agent (tasks and questions below) | Sevin runs |
| 6. Case study | `docs/case_study_CUX.md` and PDF | Claude |

## 4. Tester session (step 5, about 20 minutes each)

**Setup:** Chrome on a laptop, with headphones. Mock borrowers only: no real names, numbers or loan details. Tell the tester their voice goes to Groq and Google to make the transcript and the reply; stop if they don't agree.

**Intro, say:**
> I'm testing an AI agent that calls people about a loan payment. I'm testing the agent, not you. Please think out loud: what you expect, what surprises you, what annoys you.

**Tasks** (one card at a time; help only if stuck for 30 seconds, and note it):

| Task | Card | Settings |
|---|---|---|
| T1 | "You are Rahul. Your payment is due soon. You will pay on time." | Default |
| T2 | "You are Amit. You lost your job. You can't pay." (Hindi if they can) | Default |
| T3 | "You are Rahul again. Pay next week. Interrupt the agent once." | Interrupt on |

**After each task**, 1 = strongly disagree, 5 = strongly agree:

| Code | Statement |
|---|---|
| S1 | The agent understood what I said. |
| S2 | I knew what to say next. |
| S3 | The pace felt natural. |
| S4 | I felt pressured. *(lower is better)* |
| S5 | At the end I knew exactly what happens next. |

Then: "Best moment? Worst moment?"

**Wrap-up:** If this called you for real, would you trust it? What would make you hang up? One thing you'd change?

Notes go in `docs/cux/SESSION_NOTES.md` (one copy for each tester, P1 and P2).

## 5. Honest limits

- One or two testers find big problems but can't show averages. The case study reports what they did and said, not percentages.
- Desk research gives general principles; they still need testing with real callers in India.
- A full study with 5 or more people is the next step after this.
