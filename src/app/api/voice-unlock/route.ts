// Unlocks the paid Sarvam voice for this browser: checks VOICE_PASSWORD and sets an httpOnly cookie that /api/tts requires.
// The check runs on the server, so the password never ships in the page's JavaScript.
import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { VOICE_COOKIE, authToken } from "@/lib/auth";
import { PER_VISITOR, takeVisitorQuota, visitorQuotaUsed } from "@/lib/quota";

export async function POST(request: Request) {
  const expected = Buffer.from(process.env.VOICE_PASSWORD ?? "");
  if (!expected.length) return NextResponse.json({ error: "The Sarvam voice isn't available right now." }, { status: 503 });
  const body = await request.json().catch(() => null);
  const given = Buffer.from(typeof body?.password === "string" ? body.password : "");
  const ok = given.length === expected.length && timingSafeEqual(given, expected); // constant time

  // Same brute-force guard as the site login (shared daily counter of wrong passwords per visitor). Fails open if the DB is down.
  try {
    if ((await visitorQuotaUsed(request, "login_fail")) >= PER_VISITOR.login_fail) {
      return NextResponse.json({ error: "Too many wrong attempts. Try again tomorrow." }, { status: 429 });
    }
    if (!ok) await takeVisitorQuota(request, "login_fail");
  } catch (e) {
    console.error("voice unlock attempt counter failed", e);
  }
  if (!ok) return NextResponse.json({ error: "Wrong password." }, { status: 401 });

  const res = NextResponse.json({ ok: true });
  res.cookies.set(VOICE_COOKIE, await authToken("voice"), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
  return res;
}

// Lets the page know whether this browser already unlocked the voice (no password re-entry on every visit).
export async function GET(request: Request) {
  const cookie = request.headers.get("cookie")?.match(new RegExp(`(?:^|; )${VOICE_COOKIE}=([^;]+)`))?.[1];
  const unlocked = !!process.env.VOICE_PASSWORD && cookie === (await authToken("voice"));
  return NextResponse.json({ unlocked });
}
