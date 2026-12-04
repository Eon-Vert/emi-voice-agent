import { NextResponse, type NextRequest } from "next/server";
import { ADMIN_COOKIE, authToken } from "@/lib/auth";

// The demo is public (DECISIONS #46): only /admin needs a password. AI costs stay capped by the daily and
// per-visitor quotas, and the paid Sarvam voice keeps its own password (/api/voice-unlock, checked in /api/tts).
export async function proxy(request: NextRequest) {
  if (request.nextUrl.pathname === "/admin/login") return NextResponse.next();
  const adminOk = !!process.env.ADMIN_PASSWORD && request.cookies.get(ADMIN_COOKIE)?.value === (await authToken("admin"));
  if (adminOk) return NextResponse.next();
  if (request.nextUrl.pathname.startsWith("/api/")) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.redirect(new URL("/admin/login", request.url));
}

export const config = {
  matcher: ["/admin/:path*", "/api/admin/:path*"],
};
