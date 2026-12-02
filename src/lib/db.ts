import { neon } from "@neondatabase/serverless";
import type { ChatMessage } from "@/lib/llm";
import { callPolicy } from "@/lib/policy";

export const sql = neon(process.env.DATABASE_URL!);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Save one exchange (the user's message, if any, then the agent's reply) and return the conversation id.
// The id comes from the browser, so only reuse it if it is an open conversation for the same borrower.
export async function saveTurn(conversationId: unknown, borrowerId: string, mode: "text" | "voice", user: string | null, reply: string) {
  let id = typeof conversationId === "string" && UUID.test(conversationId) ? conversationId : null;
  if (id) {
    const rows = await sql`SELECT 1 FROM conversations WHERE id = ${id} AND borrower_id = ${borrowerId} AND ended_at IS NULL`;
    if (!rows.length) id = null;
  }
  if (!id) [{ id }] = await sql`INSERT INTO conversations (borrower_id, mode) VALUES (${borrowerId}, ${mode}) RETURNING id`;
  else if (mode === "voice") await sql`UPDATE conversations SET mode = 'voice' WHERE id = ${id}`; // voice if any turn was spoken
  const msgs: ChatMessage[] = [...(user ? [{ role: "user" as const, text: user }] : []), { role: "assistant", text: reply }];
  for (const m of msgs) await sql`INSERT INTO turns (conversation_id, role, text) VALUES (${id}, ${m.role}, ${m.text})`;
  return id as string;
}

// Saving must never break the call: log the failure and carry on without an id.
export async function trySaveTurn(...args: Parameters<typeof saveTurn>) {
  try {
    return await saveTurn(...args);
  } catch (e) {
    console.error("saveTurn failed", e);
    return null;
  }
}

// Would a real call to this borrower be allowed now? Run before the call's first turn is saved, so it isn't counted.
// Never breaks the call: on a DB error it reports nothing.
export async function tryCallPolicy(borrowerId: string) {
  try {
    const [r] = await sql`SELECT
        count(*) FILTER (WHERE started_at >= date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata')::int AS today,
        count(*) FILTER (WHERE started_at >= now() - interval '7 days')::int AS week,
        (SELECT o.callback_at FROM outcomes o JOIN conversations c ON c.id = o.conversation_id
          WHERE c.borrower_id = ${borrowerId} ORDER BY o.created_at DESC LIMIT 1) AS callback_at
      FROM conversations WHERE borrower_id = ${borrowerId}`;
    return callPolicy({ now: new Date(), callsToday: r.today, callsThisWeek: r.week, callbackAt: r.callback_at ? new Date(r.callback_at) : null });
  } catch (e) {
    console.error("call policy check failed", e);
    return null;
  }
}
