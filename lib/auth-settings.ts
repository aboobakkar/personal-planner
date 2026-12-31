/** Settings of Google sign-in. Also read by `npm run db:check`, so nothing here may depend on the server. */
export type AuthSettings = { baseURL: string; secret: string; googleClientId: string; googleClientSecret: string };

/** Stops instead of starting with a missing or weak setting. Messages name the setting, never its value. */
export function readAuthSettings(env: Record<string, string | undefined> = process.env): AuthSettings {
  const read = (name: string) => {
    const value = env[name]?.trim();
    if (!value) throw new Error(`${name} is not set.`);
    return value;
  };
  const url = URL.parse(read("BETTER_AUTH_URL"));
  const local = url?.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname);
  if (!url || url.pathname !== "/" || (url.protocol !== "https:" && !local)) {
    throw new Error("BETTER_AUTH_URL must be the site's https:// address, without a path.");
  }
  const secret = read("BETTER_AUTH_SECRET");
  if (secret.length < 32) throw new Error("BETTER_AUTH_SECRET must have at least 32 characters (openssl rand -hex 32).");
  return { baseURL: url.origin, secret, googleClientId: read("GOOGLE_CLIENT_ID"), googleClientSecret: read("GOOGLE_CLIENT_SECRET") };
}
