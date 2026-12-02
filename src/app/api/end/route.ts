import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { getLLM } from "@/lib/llm";
import { quotaResponse, takeQuota } from "@/lib/quota";
import { extractionPrompt, HANDOFF_OUTCOMES, parseOutcome, type Outcome } from "@/lib/outcome";
import { errorResponse } from "@/lib/turn";

// End a call: read the transcript from the DB (not the browser), extract the outcome, save it, open a callback task if needed.
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const id = String(body?.conversationId ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  try {
    const [conv] = await sql`SELECT ended_at FROM conversations WHERE id = ${id}`;
    if (!conv) return NextResponse.json({ error: "Call not found" }, { status: 404 });
    if (conv.ended_at) {
      const [saved] = await sql`SELECT outcome, to_char(promised_date, 'YYYY-MM-DD') AS promised_date, promised_amount, sentiment, summary FROM outcomes WHERE conversation_id = ${id}`;
      return NextResponse.json({ ...saved, callback: HANDOFF_OUTCOMES.includes(saved?.outcome) });
    }
    const turns = await sql`SELECT role, text FROM turns WHERE conversation_id = ${id} ORDER BY id`;
    let result: Outcome | null;
    if (!turns.some((t) => t.role === "user")) {
      // Customer never spoke: no need to spend an LLM call.
      result = { outcome: "no_response", promised_date: null, promised_amount: null, callback_at: null, sentiment: "neutral", summary: "The customer did not respond." };
    } else {
      if (!(await takeQuota("llm"))) return quotaResponse("llm");
      const transcript = turns.map((t) => `${t.role === "user" ? "Customer" : "Agent"}: ${t.text}`).join("\n");
      const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }); // YYYY-MM-DD in IST
      result = parseOutcome(await getLLM().reply(extractionPrompt(today), [{ role: "user", text: transcript }]));
      if (!result) return NextResponse.json({ error: "Couldn't read the outcome. Try again." }, { status: 502 });
    }
    const callback = HANDOFF_OUTCOMES.includes(result.outcome);
    await sql.transaction([
      sql`UPDATE conversations SET ended_at = now() WHERE id = ${id}`,
      sql`INSERT INTO outcomes (conversation_id, outcome, promised_date, promised_amount, callback_at, sentiment, summary)
          VALUES (${id}, ${result.outcome}, ${result.promised_date}, ${result.promised_amount}, ${result.callback_at}, ${result.sentiment}, ${result.summary})`,
      ...(callback ? [sql`INSERT INTO callback_tasks (conversation_id, reason) VALUES (${id}, ${`${result.outcome}: ${result.summary}`})`] : []),
    ]);
    return NextResponse.json({ ...result, callback });
  } catch (e) {
    const { body: err, status } = errorResponse(e);
    return NextResponse.json(err, { status });
  }
}
