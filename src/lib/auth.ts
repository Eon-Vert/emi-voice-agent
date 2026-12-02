// The cookie holds a SHA-256 fingerprint of the password, never the password itself.
// Changing a password changes the fingerprint, which logs everyone out.
// Two gates: SITE_PASSWORD for the demo, ADMIN_PASSWORD (in addition) for /admin.
export const AUTH_COOKIE = "site_auth";
export const ADMIN_COOKIE = "admin_auth";

export async function authToken(area: "site" | "admin" = "site"): Promise<string> {
  const password = area === "admin" ? process.env.ADMIN_PASSWORD : process.env.SITE_PASSWORD;
  if (!password) throw new Error(`${area === "admin" ? "ADMIN" : "SITE"}_PASSWORD is not set`);
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`emi-${area === "admin" ? "admin" : "gate"}:` + password));
  return Buffer.from(hash).toString("hex");
}
