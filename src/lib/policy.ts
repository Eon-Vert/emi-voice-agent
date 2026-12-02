// Call-policy check (RBI RBC Directions 2026, para 100Y(4) and 100Z; see docs/COMPLIANCE.md).
// No imports, so `npm test` can load it directly. DEMO MODE: the website only SHOWS the result, never blocks,
// so a reviewer can demo at any hour. A real dialer would refuse to dial when this returns any reason.
export const CALL_HOURS = { start: 8, end: 19 }; // borrower's local time (IST)
// RBI says "no excessive calling" without a number; these limits are our assumption.
export const MAX_CALLS_PER_DAY = 3;
export const MAX_CALLS_PER_WEEK = 10;

export type PolicyInput = { now: Date; callsToday: number; callsThisWeek: number; callbackAt: Date | null };

const IST = (d: Date, o: Intl.DateTimeFormatOptions) => d.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", ...o });

// Returns the reasons a real call would be blocked right now; empty = allowed.
export function callPolicy({ now, callsToday, callsThisWeek, callbackAt }: PolicyInput): string[] {
  const reasons: string[] = [];
  const hour = Number(IST(now, { hour: "numeric", hourCycle: "h23" }));
  // shortcut: a callback the borrower asked for outside 8–19 is still blocked; RBI allows it, add when a dialer exists.
  if (hour < CALL_HOURS.start || hour >= CALL_HOURS.end)
    reasons.push(`outside calling hours (${CALL_HOURS.start}:00–${CALL_HOURS.end}:00 IST, RBI 100Y(4))`);
  if (callsToday >= MAX_CALLS_PER_DAY) reasons.push(`already ${callsToday} calls today (limit ${MAX_CALLS_PER_DAY}, RBI 100Z)`);
  if (callsThisWeek >= MAX_CALLS_PER_WEEK) reasons.push(`already ${callsThisWeek} calls this week (limit ${MAX_CALLS_PER_WEEK}, RBI 100Z)`);
  if (callbackAt && callbackAt > now)
    reasons.push(`borrower asked to be called at ${IST(callbackAt, { dateStyle: "medium", timeStyle: "short" })}`);
  return reasons;
}
