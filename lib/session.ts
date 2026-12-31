/** Signed session token (HMAC-SHA256). Uses Web Crypto so it also runs in proxy.ts. */
export const SESSION_COOKIE = "planner_session";
export const SESSION_MAX_AGE = 60 * 60 * 24 * 30;
/** Marks a device that has signed in before. It opens nothing; it only skips the login limit shared by all addresses. */
export const DEVICE_COOKIE = "planner_device";
export const DEVICE_MAX_AGE = 60 * 60 * 24 * 365;

type Purpose = "session" | "device";
/** The purpose is part of what is signed, so a device token never passes as a session. */
const message = (purpose: Purpose, expires: string | number) => (purpose === "session" ? String(expires) : `${purpose}:${expires}`);

const encoder = new TextEncoder();

async function sign(message: string): Promise<string> {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 16) throw new Error("AUTH_SECRET must be set (16+ characters).");
  // Including the password means changing it logs out every device.
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(`${secret}:${process.env.APP_PASSWORD ?? ""}`),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, encoder.encode(message));
  return Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function safeEqual(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

export async function createToken(purpose: Purpose = "session"): Promise<string> {
  const expires = Math.floor(Date.now() / 1000) + (purpose === "session" ? SESSION_MAX_AGE : DEVICE_MAX_AGE);
  return `${expires}.${await sign(message(purpose, expires))}`;
}

export async function verifyToken(token: string | undefined, purpose: Purpose = "session"): Promise<boolean> {
  if (!token || !process.env.APP_PASSWORD) return false;
  const [expires, mac] = token.split(".");
  if (!/^\d+$/.test(expires) || !mac || Number(expires) * 1000 < Date.now()) return false;
  return safeEqual(mac, await sign(message(purpose, expires)));
}
