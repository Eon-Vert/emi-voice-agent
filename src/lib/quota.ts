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
