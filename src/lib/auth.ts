// The cookie holds a SHA-256 fingerprint of the password, never the password itself.
// Changing a password changes the fingerprint, which logs everyone out.
// Gates: SITE_PASSWORD for the demo, ADMIN_PASSWORD (in addition) for /admin, VOICE_PASSWORD for the paid Sarvam voice.
export const AUTH_COOKIE = "site_auth";
export const ADMIN_COOKIE = "admin_auth";
export const VOICE_COOKIE = "voice_auth";

type Area = "site" | "admin" | "voice";
const PASSWORD_ENV: Record<Area, string> = { site: "SITE_PASSWORD", admin: "ADMIN_PASSWORD", voice: "VOICE_PASSWORD" };
const SALT: Record<Area, string> = { site: "gate", admin: "admin", voice: "voice" };

export async function authToken(area: Area = "site"): Promise<string> {
  const password = process.env[PASSWORD_ENV[area]];
  if (!password) throw new Error(`${PASSWORD_ENV[area]} is not set`);
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`emi-${SALT[area]}:` + password));
  return Buffer.from(hash).toString("hex");
}
