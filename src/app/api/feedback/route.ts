import { NextResponse } from "next/server";
import { sql } from "@/lib/db";

// Tester feedback after a call: rating 1–5 + optional comment. Re-sending replaces the earlier answer.
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const id = String(body?.conversationId ?? "");
  const rating = body?.rating;
  const comment = typeof body?.comment === "string" ? body.comment.trim().slice(0, 1000) : "";
  if (!/^[0-9a-f-]{36}$/i.test(id) || !Number.isInteger(rating) || rating < 1 || rating > 5) {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }
  try {
    // Only ended calls take feedback (also proves the id is real).
    const rows = await sql`
      INSERT INTO feedback (conversation_id, rating, comment)
      SELECT id, ${rating}, ${comment || null} FROM conversations WHERE id = ${id} AND ended_at IS NOT NULL
      ON CONFLICT (conversation_id) DO UPDATE SET rating = EXCLUDED.rating, comment = EXCLUDED.comment, created_at = now()
      RETURNING conversation_id`;
    if (!rows.length) return NextResponse.json({ error: "End the call first." }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Couldn't save feedback. Try again." }, { status: 502 });
  }
}
