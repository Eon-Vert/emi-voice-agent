// The cookie holds a SHA-256 fingerprint of SITE_PASSWORD, never the password itself.
// Changing SITE_PASSWORD changes the fingerprint, which logs everyone out.
export const AUTH_COOKIE = "site_auth";

export async function authToken(): Promise<string> {
  const password = process.env.SITE_PASSWORD;
  if (!password) throw new Error("SITE_PASSWORD is not set");
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("emi-gate:" + password));
  return Buffer.from(hash).toString("hex");
}
