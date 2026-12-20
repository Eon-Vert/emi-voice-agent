import { neon } from "@neondatabase/serverless";
import { connection } from "next/server";
import { withCurrentDueDate, type Borrower } from "@/lib/borrowers";
import { callPolicy } from "@/lib/policy";

export const sql = neon(process.env.DATABASE_URL!);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// The conversation id is decided before the reply (no DB round trip), so saving can run after the response is sent.
// New call → fresh id; otherwise reuse the browser's id if it looks like one.
export function conversationIdFor(given: unknown, newCall: boolean) {
  return !newCall && typeof given === "string" && UUID.test(given) ? given : crypto.randomUUID();
}

// Save one exchange (the user's message, if any, then the agent's reply).
// The id comes from the browser, so turns are only written to an open conversation of the same borrower.
export type TurnMeta = { decision?: string; model?: string; sttMs?: number; llmMs?: number };
export async function saveTurn(id: string, borrowerId: string, mode: "text" | "voice", user: string | null, reply: string, meta: TurnMeta = {}) {
  await sql`INSERT INTO conversations (id, borrower_id, mode) VALUES (${id}, ${borrowerId}, ${mode}) ON CONFLICT (id) DO NOTHING`;
  const [open] = await sql`SELECT 1 FROM conversations WHERE id = ${id} AND borrower_id = ${borrowerId} AND ended_at IS NULL`;
  if (!open) throw new Error(`conversation ${id} is not open for ${borrowerId}; turn not saved`);
  if (mode === "voice") await sql`UPDATE conversations SET mode = 'voice' WHERE id = ${id}`; // voice if any turn was spoken
  if (user) await sql`INSERT INTO turns (conversation_id, role, text) VALUES (${id}, 'user', ${user})`;
  await sql`INSERT INTO turns (conversation_id, role, text, decision, model, stt_ms, llm_ms)
    VALUES (${id}, 'assistant', ${reply}, ${meta.decision ?? null}, ${meta.model ?? null}, ${meta.sttMs ?? null}, ${meta.llmMs ?? null})`;
}

// Saving must never break the call: log the failure and carry on without an id.
export async function trySaveTurn(...args: Parameters<typeof saveTurn>) {
  try {
    await saveTurn(...args);
  } catch (e) {
    console.error("saveTurn failed", e);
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

// Borrower profiles live in the DB (editable on /admin); src/lib/borrowers.ts is only the seed.
const BORROWER_COLUMNS = `id, name, phone_last4 AS "phoneLast4", to_char(date_of_birth, 'YYYY-MM-DD') AS "dateOfBirth", language,
  loan_id AS "loanId", product, emi_amount AS "emiAmount", days_overdue AS "daysOverdue", scenario`; // constant text, no user input

export async function listBorrowers() {
  await connection(); // only on a real request, never at build time
  const rows = (await sql.query(`SELECT ${BORROWER_COLUMNS} FROM borrowers ORDER BY id`)) as Omit<Borrower, "dueDate">[];
  return rows.map((b) => withCurrentDueDate(b));
}

export async function findBorrower(id: string) {
  const [b] = await sql.query(`SELECT ${BORROWER_COLUMNS} FROM borrowers WHERE id = $1`, [id]);
  return b ? withCurrentDueDate(b as Omit<Borrower, "dueDate">) : undefined;
}
