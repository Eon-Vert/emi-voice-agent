import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { AUTH_COOKIE, authToken } from "@/lib/auth";

export async function POST(request: Request) {
  const form = await request.formData();
  const given = Buffer.from(String(form.get("password") ?? ""));
  const expected = Buffer.from(process.env.SITE_PASSWORD ?? "");
  // Constant-time compare so response timing doesn't leak how many characters matched.
  const ok = expected.length > 0 && given.length === expected.length && timingSafeEqual(given, expected);

  // 303 turns the POST into a normal GET page load.
  const res = NextResponse.redirect(new URL(ok ? "/" : "/login?error=1", request.url), 303);
  if (ok) {
    res.cookies.set(AUTH_COOKIE, await authToken(), {
      httpOnly: true, // browser JavaScript can't read it
      secure: process.env.NODE_ENV === "production", // HTTPS only when deployed
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7, // 7 days
    });
  }
  return res;
}
