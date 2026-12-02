# Compliance map (Phase 4)

Each rule: what it says, official source, and where it is (or would be) enforced. Sources checked 2 Dec 2026.
"Demo" = this is a web simulation (no real phone calls), so some rules are shown, not enforced. Not legal advice.

## 1. RBI — recovery conduct
Source: RBI (NBFC – Responsible Business Conduct) Third Amendment Directions, 2026, RBI/2026-27/230, DOR.MCS.REC.No.199/01-01-039/2026-27, issued 6 Aug 2026, **in force 1 Jan 2027**
(https://www.rbi.org.in/scripts/NotificationUser.aspx?Id=13672&Mode=0; banks: Id=13665; press release prid=63305). Consolidates the older recovery-agent circulars.

| Rule | Para | Where enforced |
|---|---|---|
| Contact only 08:00–19:00 (borrower's time), unless the borrower asks otherwise; honour "don't call at X" | 100Y(4) | Step 3: calling-hours check before a call. Demo mode (website default): never blocks, shows "a real call would be blocked now". Borrower's preferred time captured in the outcome |
| Discuss the debt only with the borrower or guarantor | 100Y(1) | Done (Phase 1): identity check in code gates loan details. Step 2: code check that no loan words reach an unverified caller (fixes "account ke silsile mein" leak) |
| No abusive/threatening language, no threats, no humiliation, no privacy intrusion | 100Z | Prompt rules (Phase 1) + step 4: output guard on the agent's replies + tests |
| No anonymous calls; no harassing relatives/friends | 100Z | Opening names the lender (step 2); third party → no details, ask for a good time, end (Phase 1) |
| No excessive calling | 100Z | Step 3: max attempts per borrower per day/week in the policy check (demo: shown) |
| Log time and number of every call; record and keep recordings 6 months; tell the borrower it's recorded | 100P | Done (Phase 3): every conversation + transcript stored with timestamps. Step 2: recording disclosure in the opening. Step 5: retention rule |

## 2. Calling numbers — TRAI / RBI
- RBI/2024-25/105 (17 Jan 2025), "Prevention of financial frauds perpetrated using voice calls and SMS" (https://www.rbi.org.in/scripts/NotificationUser.aspx?Id=12770&Mode=0): service/transactional calls to existing customers only from the **1600 series**, promotional from 140; headers registered on **DLT**; no plain 10-digit numbers; no sales content on 1600 calls.
- TRAI TCCCPR amendment, 12 Feb 2025 (https://www.trai.gov.in/sites/default/files/2025-02/Regulation_12022025.pdf): robocalls only from the special series; misuse → bar/disconnection.
- EMI reminder = service call to an existing customer (our reading) → 1600 number, DND does not apply (DND covers promotional).
- Where: not applicable on the web demo. With real calls: telephony adapter config (Exotel/Plivo DLT-registered 1600 header) + a rule that the agent never upsells (prompt + output guard, step 4).

## 3. AI and recording disclosure
- No Indian rule found that requires disclosing an AI caller → best practice (and avoids the "anonymous call" ban). Recording notice: RBI 100P "reasonable precautions such as intimating".
- Where: step 2 — fixed opening line in code (not left to the LLM): AI assistant + lender name + "this call is recorded".

## 4. DPDP Act 2023 and Rules 2025
Act 22 of 2023 (https://www.meity.gov.in/static/uploads/2024/06/2bf1f0e9f04e6fb4f8fef35e82c42aa5.pdf); DPDP Rules G.S.R. 846(E), 13 Nov 2025 (https://www.meity.gov.in/static/uploads/2025/11/53450e6e5dc0bfa85ebd78686cadad39.pdf). Main duties apply from **13 May 2027** (only secondary sources read for dates; verify before relying).

| Duty | Where |
|---|---|
| Notice + purpose limitation (collect only for the loan) | Step 5: notice on the site; mock data only |
| Security safeguards; access logs ≥ 1 year | Done: password gate, secrets in env vars, DB credentials server-only. Phase 5: logging/monitoring |
| Erase when the purpose ends | Step 5: retention script (delete transcripts older than N days; 6-month RBI minimum applies to real recordings) |
| Breach: notify people without delay, Board within 72 h | Runbook note (Phase 5) |
| Rights: access, correction, erasure, grievance | Phase 5 admin page; documented here as the gap |

## Unverified / to re-check
TRAI 19 Nov 2025 Direction (1600 migration deadlines), the 2018 TCCCPR base text, DPDP texts themselves, and how RBI's ID-card rule (written for visits) maps to phone/AI calls.

## Where it lives in code (Phase 4 done)
- Opening (AI + lender + recording) and identity guard: `src/lib/agent.ts` (`openingLine`, `leaksLoanInfo`), applied in `src/lib/turn.ts`.
- Calling hours, attempt limits, "call me at X": `src/lib/policy.ts`, `tryCallPolicy` in `src/lib/db.ts` (demo mode: shown, not enforced).
- Conduct (threats, shaming, waivers, upsell; abusive caller; manipulation): `src/lib/conduct.ts`, applied in `src/lib/turn.ts`.
- DPDP notice and retention: `src/app/privacy/page.tsx`, `scripts/retention.ts`.
- Tests: `scripts/agent.test.mjs`, `policy.test.mjs`, `conduct.test.mjs`.
