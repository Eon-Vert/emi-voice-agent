# Desk research: conversation design principles for an EMI reminder call

Written 4 Dec 2026. Step 1 of `RESEARCH_PLAN.md`. Sources are public guidance, research papers, regulation and vendor material. Vendor claims are marked **(vendor)**: they are industry opinion, not evidence.

## 1. What the sources say

### Errors and repair
- There are two error types: **no-match** (the bot heard the caller but did not understand) and **no-input** (the caller said nothing). Each needs its own reprompt. ([Google, Errors](https://developers.google.com/assistant/conversation-design/errors))
- A reprompt rephrases the question in a shorter form. It does not repeat the same words or say "I didn't understand" again and again. Dialogflow CX repeats the question once, then rephrases. ([Dialogflow CX, voice agent design](https://docs.cloud.google.com/dialogflow/cx/docs/concept/voice-agent-design))
- After about **3 errors in a row**, stop and give a way out, for example a human or a callback. (same sources)

### Confirmation
- Confirm only what is costly to get wrong, and keep the confirmation light. The caller must be able to correct it in the same turn. ([Google, Confirmations](https://developers.google.com/assistant/conversation-design/confirmations))
- Our own data supports this. At 8 kHz, speech-to-text turned "26 November" into "24 November", and Hindi digit pairs failed 4 of 4 times (`case_study_Skit.md` §5). A wrong date that sounds correct is the worst error.

### Pace and turn-taking
- In conversation between people, the average gap between turns is about **200 ms**. The means go from about 7 ms (Japanese) to about 470 ms (Danish), across 10 languages. A "no" comes 100–500 ms later than a "yes". (Stivers et al. 2009, [PNAS](https://doi.org/10.1073/pnas.0903616106))
- A long pause makes the speaker seem less sure and less knowledgeable. A gap that changes from turn to turn feels worse than a gap that is longer but steady. ([Deepgram](https://deepgram.com/blog/voice-ai-latency-why-pauses-read-as-hesitation), [Agora](https://prod.agora.io/en/blog/openai-didnt-publish-gpt-lives-latency-so-we-measured-it), vendor)
- Practice targets: under about 0.8 s to first sound at the median, under about 1.5 s for the slowest 5–10%. **(vendor)** ([Twig](https://www.twig.so/blog/voice-ai-agents-latency-budget-800ms), [NVIDIA](https://perspectives.nvidia.com/nemotron-speech/task/faq/what-end-to-end-latency-should-i-target-for-a-conversational-voice-agent-to-feel/))
- Our agent: **2.4 s P50, 4.7 s P90.** That is about 12 times the human gap.
- Short fillers ("Okay, one moment") make the wait feel shorter, but the real wait stays the same. (2025 VR study, cited by vendors; not checked)

### Heuristics for conversational agents
- Published heuristic sets for chat and voice agents: [Langevin et al., CHI 2021](https://faculty.washington.edu/garyhs/docs/langevin-CHI2021-caheuristics.pdf), [Stanford speech UI heuristics](https://hci.stanford.edu/publications/2018/speech-he/sui-heuristics.html), [NN/g on voice](https://www.nngroup.com/topic/voice/), [HEUXIVA](https://www.mdpi.com/2076-3417/15/20/11178).
- Common points: say what the agent is and what it can do; keep each turn short (a caller can't scroll back); give the caller control (repeat, slow down, stop); handle errors kindly; end with a clear next step.

### Identity and disclosure in collection calls
- Order used in the US industry: first confirm the right person, then say who is calling and why, then talk about the debt. Nothing about the debt goes to another person. ([ACA International checklist](https://www.acainternational.org/?p=46931), [CallMiner](https://callminer.com/blog/what-is-mini-miranda), vendor)
- Many people fear identity theft and won't give details to an unknown caller. The industry answer: give them a way to check the caller, for example "call the number on your card or app". (ACA International)
- India: RBI's recovery rules say no threats, no shaming, no calls outside 8 am–7 pm, and no disclosure to third parties (`docs/COMPLIANCE.md`). TRAI moved bank and NBFC calls to the **1600** number series to fight spam ([Business Standard](https://business-standard.com/companies/start-ups/trai-number-mandate-debt-collection-unintended-consequences-126012101219_1.html)).

### Trust in India
- Indians got about 4,168 crore spam calls in 2025 ([Business Today](https://www.businesstoday.in/india/story/indians-received-over-4000-crore-spam-calls-in-2025-1189-crore-blocked-report-515765-2026-02-11)).
- In a 2023 McAfee survey, 69% of Indians could not tell an AI voice from a real one ([Business Insider](https://businessinsider.in/tech/news/7-out-of-10-indians-are-unable-to-identify-ai-voice-call-scams-and-half-fall-for-scams-with-monetary-losses/articleshow/99924644.cms)).
- In a 2025 survey of 10,000 borrowers in distress, 72% reported some harassment from recovery agents ([Deccan Herald](https://www.deccanherald.com/amp/story/business%2Femi-income-imbalance-pushing-people-to-more-loans-harassment-survey-3856038)).
- So the caller starts with suspicion and maybe fear. I found no survey on trust in **AI** recovery calls in India.

### Hardship
- Vendors say: detect hardship words (job loss, illness, death) and switch to a separate path; no pressure; offer a human. **(vendor)** (Parloa blog, exact page not kept; [Exotel](https://exotel.com/blog/ai-voice-agents-india-debt-collection-exotel/))
- A 2026 study reported that people felt less judged by AI collectors, but people scored higher on empathy. (Help Net Security, 2026; exact page not kept, not checked in full)

## 2. Teardown of public collection bots

I looked for public sample calls from Skit.ai, Exotel and other vendors. **None are public.** Skit.ai's audio demo is behind a form ([InsideARM](https://one-to-one-sellers.insidearm.com/whitepapers/listen-to-voice-ai-in-action)), and the live demo is "on request". Vendor pages say what the bots do, not how they sound. So there is no teardown. This is a finding: the design of these calls is not public, which is one reason for this case study.

## 3. Principles for this agent

Each principle has an ID. The audit (step 2) scores the agent against these.

| ID | Principle | Source | Check in the audit |
|---|---|---|---|
| P1 | **Say who, and why, before you ask.** Name the lender and that this is an AI, and give a reason for the digits question. Don't name the debt before identity. | ACA order; heuristics; RBI third-party rule | Opening line, identity prompt |
| P2 | **Give a way to check the caller.** For example: "You can also call the number on your loan app." | ACA; scam context in India | Opening, refusal to verify |
| P3 | **Rephrase, don't repeat.** Each reprompt is shorter and different. No-input and no-match get different lines. | Google, Dialogflow | Wrong-digits lines, silence handling |
| P4 | **Three errors, then a way out.** After 3, offer a callback or the lender's number. Don't just hang up. | Google, Dialogflow | Lock line |
| P5 | **Confirm amounts and dates back**, with the weekday, in one short line the caller can correct. | Google; our 8 kHz data | Promise-to-pay turns |
| P6 | **Short turns.** One idea and at most one question in each turn. | Heuristics | Average words per reply |
| P7 | **Fill or cut the wait.** If a reply takes over about 1.5 s, say a short filler; work on the real wait too. | Turn-taking research; vendor targets | Latency data |
| P8 | **Hardship path.** On job loss, illness or death: say you understand, stop asking for payment, offer a human callback. | Vendor practice; RBI no-pressure rule | Hardship scenarios |
| P9 | **No pressure.** No threats, shame or false urgency. The caller can say no. | RBI | Conduct guard, tone |
| P10 | **Clear close.** Say what was agreed and what happens next (date, amount, who calls), then goodbye. | Heuristics | Closing turns |

## 4. Limits

- Most guidance is from US and global sources. Callers in India may want something else, for example more formality in Hindi.
- Vendor sources sell products. I used them only where public guidance agrees, and marked them.
- No public collection bot calls were available, so the principles are not checked against a competitor.
