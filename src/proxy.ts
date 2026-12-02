import { NextResponse, type NextRequest } from "next/server";
import { ADMIN_COOKIE, AUTH_COOKIE, authToken } from "@/lib/auth";

// Runs on the server before every matched request: no valid cookie → send to /login.
export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const siteOk = request.cookies.get(AUTH_COOKIE)?.value === (await authToken());
  // /admin needs the admin password as well (its login page only needs the site one).
  const needsAdmin = (path.startsWith("/admin") && path !== "/admin/login") || path.startsWith("/api/admin");
  const adminOk = !needsAdmin || (!!process.env.ADMIN_PASSWORD && request.cookies.get(ADMIN_COOKIE)?.value === (await authToken("admin")));
  if (siteOk && adminOk) return NextResponse.next();
  if (siteOk) return NextResponse.redirect(new URL("/admin/login", request.url));
  if (path.startsWith("/api/")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.redirect(new URL("/login", request.url));
}

export const config = {
  // Everything except the login and privacy pages, the login endpoint and Next's static files.
  matcher: ["/((?!login|privacy|api/login|_next/static|_next/image|favicon.ico).*)"],
};
