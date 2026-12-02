import { NextResponse, type NextRequest } from "next/server";
import { AUTH_COOKIE, authToken } from "@/lib/auth";

// Runs on the server before every matched request: no valid cookie → send to /login.
export async function proxy(request: NextRequest) {
  if (request.cookies.get(AUTH_COOKIE)?.value === (await authToken())) {
    return NextResponse.next();
  }
  if (request.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.redirect(new URL("/login", request.url));
}

export const config = {
  // Everything except the login and privacy pages, the login endpoint and Next's static files.
  matcher: ["/((?!login|privacy|api/login|_next/static|_next/image|favicon.ico).*)"],
};
