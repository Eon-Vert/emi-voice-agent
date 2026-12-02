import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { ADMIN_COOKIE, AUTH_COOKIE, authToken } from "@/lib/auth";
import { PER_VISITOR, takeVisitorQuota, visitorQuotaUsed } from "@/lib/quota";

export async function POST(request: Request) {
  const form = await request.formData();
  const admin = form.get("area") === "admin"; // /admin/login posts here too
  const home = admin ? "/admin" : "/";
  const back = admin ? "/admin/login" : "/login";
  const given = Buffer.from(String(form.get("password") ?? ""));
  const expected = Buffer.from((admin ? process.env.ADMIN_PASSWORD : process.env.SITE_PASSWORD) ?? "");
  // Constant-time compare so response timing doesn't leak how many characters matched.
  const ok = expected.length > 0 && given.length === expected.length && timingSafeEqual(given, expected);

  // Brute-force guard: 10 wrong passwords per visitor per day, then even the right one is refused until the reset.
  // Fails open if the DB is down (logged), so an outage doesn't lock everyone out.
  try {
    if ((await visitorQuotaUsed(request, "login_fail")) >= PER_VISITOR.login_fail) {
      return NextResponse.redirect(new URL(`${back}?error=locked`, request.url), 303);
    }
    if (!ok) await takeVisitorQuota(request, "login_fail");
  } catch (e) {
    console.error("login attempt counter failed", e);
  }

  // 303 turns the POST into a normal GET page load.
  const res = NextResponse.redirect(new URL(ok ? home : `${back}?error=1`, request.url), 303);
  if (ok) {
    res.cookies.set(admin ? ADMIN_COOKIE : AUTH_COOKIE, await authToken(admin ? "admin" : "site"), {
      httpOnly: true, // browser JavaScript can't read it
      secure: process.env.NODE_ENV === "production", // HTTPS only when deployed
      sameSite: "lax",
      path: "/",
      maxAge: admin ? 60 * 60 * 8 : 60 * 60 * 24 * 7, // admin: 8 hours; site: 7 days
    });
  }
  return res;
}
