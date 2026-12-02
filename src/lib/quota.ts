import { createHash } from "node:crypto";
import { sql } from "@/lib/db";

// Daily caps, below the free tiers so testers can't exhaust them (Sevin keeps the headroom).
// Gemini 3.5 Flash Lite: 500 req/day · Groq Whisper: 2,000 req/day · Sarvam: ₹100 credits ≈ 50K characters.
export const DEFAULTS = { conversation: 40, llm: 400, stt: 1500, sarvam_chars: 5000 } as const;
export type QuotaKind = keyof typeof DEFAULTS;

export const QUOTA_MESSAGES: Record<QuotaKind, string> = {
  conversation: "Today's call limit for testers is reached. Please try again tomorrow (resets 1:30 pm IST).",
  llm: "Today's AI limit for testers is reached. Please try again tomorrow (resets 1:30 pm IST).",
  stt: "Today's voice limit is reached. Type your replies instead, or try tomorrow.",
  sarvam_chars: "Today's Sarvam voice allowance is used up. Switch Voice to Browser (free).",
};

// The JSON error a route returns when a cap is hit (429 = "too many requests").
export function quotaResponse(kind: QuotaKind) {
  return Response.json({ error: QUOTA_MESSAGES[kind], limit: kind }, { status: 429 });
}

export function limit(kind: QuotaKind) {
  return Number(process.env[`DAILY_CAP_${kind.toUpperCase()}`] ?? DEFAULTS[kind]);
}

// Atomically add `amount` if it stays within today's cap. Returns false when over the cap.
// Fails closed: if the DB is down this throws, so the paid/free-tier call is not made.
export async function takeQuota(kind: QuotaKind, amount = 1): Promise<boolean> {
  const rows = await sql`
    INSERT INTO usage (day, kind, count)
    VALUES ((now() AT TIME ZONE 'America/Los_Angeles')::date, ${kind}, ${amount})
    ON CONFLICT (day, kind) DO UPDATE SET count = usage.count + ${amount}
    WHERE usage.count + ${amount} <= ${limit(kind)}
    RETURNING count`;
  return rows.length > 0 && amount <= limit(kind);
}

// Per-visitor caps, so one person (or a script) can't use the whole shared daily budget.
// The visitor is a salted hash of their IP: no raw IP is stored. Vercel sets x-forwarded-for itself, so it can't be faked there.
// shortcut: people behind one office/mobile network share a cap; upgrade to per-tester logins (Phase 6) if that bites.
export const PER_VISITOR = { llm: 150, login_fail: 10 } as const;
export function visitor(request: Request) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  return createHash("sha256").update("visitor:" + (process.env.SITE_PASSWORD ?? "") + ip).digest("hex").slice(0, 16);
}

// Same atomic upsert as takeQuota, keyed "<kind>:<visitor>" in the usage table.
export async function takeVisitorQuota(request: Request, kind: keyof typeof PER_VISITOR): Promise<boolean> {
  const key = `${kind}:${visitor(request)}`;
  const rows = await sql`
    INSERT INTO usage (day, kind, count) VALUES ((now() AT TIME ZONE 'America/Los_Angeles')::date, ${key}, 1)
    ON CONFLICT (day, kind) DO UPDATE SET count = usage.count + 1
    WHERE usage.count + 1 <= ${PER_VISITOR[kind]}
    RETURNING count`;
  return rows.length > 0;
}

export async function visitorQuotaUsed(request: Request, kind: keyof typeof PER_VISITOR): Promise<number> {
  const [row] = await sql`SELECT count FROM usage WHERE day = (now() AT TIME ZONE 'America/Los_Angeles')::date AND kind = ${`${kind}:${visitor(request)}`}`;
  return row?.count ?? 0;
}

export const VISITOR_LIMIT_ERROR = { error: "You've reached today's per-person AI limit. Please try again tomorrow (resets 1:30 pm IST)." };
