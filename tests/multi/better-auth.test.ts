import { inspect } from "node:util";
import { getTableColumns, sql } from "drizzle-orm";
import { getAuthTables } from "better-auth/db";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as tables from "@/db/auth-schema";
import { readAuthSettings } from "@/lib/auth-settings";
import { createAuth, handleAuthRequest, type Auth } from "@/lib/better-auth";
import { admin, auth as db, empty, invite } from "./setup";

const ORIGIN = "https://planner.example";
const settings = { baseURL: ORIGIN, secret: "0f9a".repeat(16), googleClientId: "client-id", googleClientSecret: "client-secret" };
const open = createAuth(db, settings, { allowSignUp: true });
const closed = createAuth(db, settings);

beforeEach(async () => {
  await empty();
  await invite("friend@example.com");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type Profile = { sub?: string; email?: string; email_verified?: boolean };
/** Google's answer to the code exchange. No test reaches the network. */
function fakeGoogle({ sub = "g-1", email = "friend@example.com", email_verified = true }: Profile) {
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const claims = { iss: "https://accounts.google.com", aud: "client-id", iat: now, exp: now + 3600, sub, email, email_verified, name: "Friend" };
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url !== "https://oauth2.googleapis.com/token") throw new Error(`Unexpected request to ${url}`);
    return Response.json({ access_token: "SECRET-ACCESS", refresh_token: "SECRET-REFRESH", expires_in: 3600, token_type: "Bearer", id_token: `${part({ alg: "RS256" })}.${part(claims)}.x` });
  });
}

const cookiesOf = (response: Response) => response.headers.getSetCookie().map((cookie) => cookie.split(";")[0]).join("; ");
const post = (path: string, body: object, headers: Record<string, string> = {}) =>
  new Request(`${ORIGIN}/api/auth${path}`, { method: "POST", headers: { "content-type": "application/json", origin: ORIGIN, "x-forwarded-for": "203.0.113.7", ...headers }, body: JSON.stringify(body) });

async function signIn(auth: Auth, profile: Profile = {}) {
  fakeGoogle(profile);
  const start = await handleAuthRequest(auth, post("/sign-in/social", { provider: "google", callbackURL: "/" }));
  const google = new URL(((await start.json()) as { url: string }).url);
  const back = new Request(`${ORIGIN}/api/auth/callback/google?code=c&state=${google.searchParams.get("state")}`, { headers: { cookie: cookiesOf(start), "x-forwarded-for": "203.0.113.7" } });
  const done = await handleAuthRequest(auth, back);
  return { google, back, done, cookie: cookiesOf(done), location: done.headers.get("location") };
}
const sessionOf = (auth: Auth, cookie: string) => auth.api.getSession({ headers: new Headers({ cookie }) });

describe("tables", () => {
  it("have every column Better Auth expects", () => {
    const expected = getAuthTables(open.options);
    const ours = { user: tables.users, session: tables.sessions, account: tables.accounts, verification: tables.verifications, rateLimit: tables.rateLimits };
    expect(Object.keys(expected).sort()).toEqual(Object.keys(ours).sort());
    for (const [name, table] of Object.entries(ours)) {
      expect(Object.keys(getTableColumns(table)), name).toEqual(expect.arrayContaining(["id", ...Object.keys(expected[name].fields)]));
    }
  });
});

describe("Google sign-in", () => {
  it("asks Google only for identity, with a one-time state and PKCE", async () => {
    const { google } = await signIn(open);
    expect(google.origin).toBe("https://accounts.google.com");
    expect(google.searchParams.get("scope")?.split(" ").sort()).toEqual(["email", "openid", "profile"]);
    expect(google.searchParams.get("redirect_uri")).toBe(`${ORIGIN}/api/auth/callback/google`);
    expect(google.searchParams.get("code_challenge_method")).toBe("S256");
  });
  it("creates one user with a session in the database, and keeps no tokens or address", async () => {
    const { done, cookie, location } = await signIn(open);
    expect(location).toBe("/");
    const flags = done.headers.getSetCookie().find((c) => c.includes("session_token="));
    for (const flag of ["__Secure-", "HttpOnly", "Secure", "SameSite=Lax"]) expect(flags).toContain(flag);
    expect((await sessionOf(open, cookie))?.user.email).toBe("friend@example.com");
    await signIn(open);
    const [users, accounts, sessions] = [await db.select().from(tables.users), await db.select().from(tables.accounts), await db.select().from(tables.sessions)];
    expect([users.length, accounts.length, sessions.length]).toEqual([1, 1, 2]);
    expect(users[0].id).toMatch(/^[0-9a-f-]{36}$/);
    expect(JSON.stringify(accounts)).not.toContain("SECRET");
    expect(accounts[0].idToken).toBeNull();
    expect(sessions.every((s) => s.ipAddress === null)).toBe(true);
  });
  it("creates nobody while sign-up is closed, but lets existing users in", async () => {
    const refused = await signIn(closed);
    expect(refused.location).toContain("/login?error=");
    expect(refused.cookie).not.toMatch(/session_token=[^;]/);
    expect(await db.select().from(tables.users)).toEqual([]);
    await signIn(open);
    expect(await sessionOf(closed, (await signIn(closed)).cookie)).not.toBeNull();
  });
  it("lets in only invited people, with one answer for everyone else", async () => {
    const answers = [];
    for (const email of ["stranger@example.com", "expired@example.com"]) {
      if (email.startsWith("expired")) await invite(email, { expiresAt: new Date(Date.now() - 1000) });
      const { location, cookie } = await signIn(open, { sub: email, email });
      expect(cookie).not.toMatch(/session_token=[^;]/);
      answers.push(location);
    }
    expect(answers[0]).toContain("/login?error=");
    expect(answers[1]).toBe(answers[0]);
    expect(await db.select().from(tables.users)).toEqual([]);
    // Google may write an address with capitals; the invite is in lower case.
    expect((await signIn(open, { email: "Friend@Example.com" })).location).toBe("/");
  });
  it("refuses a disabled account", async () => {
    const { cookie } = await signIn(open);
    await db.update(tables.users).set({ disabledAt: new Date() });
    expect(await sessionOf(open, cookie)).toBeNull();
    const again = await signIn(open);
    expect(again.location).toMatch(/^\/login\?error=/);
    expect(again.cookie).not.toMatch(/session_token=[^;]/);
    expect(await db.select().from(tables.sessions)).toEqual([]);
  });
  it("refuses an unverified address, also for an existing user", async () => {
    expect((await signIn(open, { email_verified: false })).location).toContain("/login?error=");
    expect(await db.select().from(tables.users)).toEqual([]);
    await signIn(open);
    expect((await signIn(open, { email_verified: false })).location).toContain("/login?error=");
    expect(await db.select().from(tables.sessions)).toHaveLength(1);
  });
  it("does not let another Google account in by a matching address", async () => {
    await signIn(open);
    expect((await signIn(open, { sub: "g-2" })).location).toContain("/login?error=");
    expect(await db.select().from(tables.accounts)).toHaveLength(1);
  });
  it("creates one user when the same person signs in twice at the same moment", async () => {
    const results = await Promise.all([signIn(open), signIn(open)]);
    expect(results.some((result) => result.location === "/")).toBe(true);
    expect(await db.select().from(tables.users)).toHaveLength(1);
    expect(await db.select().from(tables.accounts)).toHaveLength(1);
  });
  it("accepts each callback once, and only in the browser that started it", async () => {
    const { back } = await signIn(open);
    expect((await handleAuthRequest(open, back.clone())).headers.get("location")).toContain("error=");
    const start = await handleAuthRequest(open, post("/sign-in/social", { provider: "google", callbackURL: "/" }));
    const state = new URL(((await start.json()) as { url: string }).url).searchParams.get("state");
    const stolen = await handleAuthRequest(open, new Request(`${ORIGIN}/api/auth/callback/google?code=c&state=${state}`));
    expect(stolen.headers.get("location")).toContain("error=");
    expect(await db.select().from(tables.sessions)).toHaveLength(1);
  });
  it("saves the user and their Google account together or not at all", async () => {
    await admin.execute(sql`alter table accounts add constraint broken check (account_id <> 'g-1')`);
    try {
      const written: unknown[] = [];
      for (const method of ["log", "info", "warn", "error"] as const) vi.spyOn(console, method).mockImplementation((...args) => void written.push(...args.map((arg) => (arg instanceof Error ? inspect(arg) : arg))));
      await signIn(open).catch(() => {});
      expect(await db.select().from(tables.users)).toEqual([]);
      expect(await db.select().from(tables.invites)).toMatchObject([{ acceptedAt: null }]);
      // 23514: check violation. The code is enough to look into it, and names nobody.
      expect(written.join("\n")).toContain("23514");
      expect(written.join("\n")).not.toMatch(/friend@example\.com|SECRET|g-1/);
    } finally {
      await admin.execute(sql`alter table accounts drop constraint broken`);
    }
  });
});

describe("sessions", () => {
  it("end at once when signed out, removed or expired", async () => {
    const first = (await signIn(open)).cookie;
    expect((await handleAuthRequest(open, post("/sign-out", {}, { cookie: first }))).status).toBe(200);
    expect(await sessionOf(open, first)).toBeNull();
    const second = (await signIn(open)).cookie;
    await db.update(tables.sessions).set({ expiresAt: new Date(Date.now() - 1000) });
    expect(await sessionOf(open, second)).toBeNull();
    const third = (await signIn(open)).cookie;
    await db.delete(tables.users);
    expect(await sessionOf(open, third)).toBeNull();
    expect(await sessionOf(open, third.replace(/session_token=\w{5}/, "session_token=AAAAA"))).toBeNull();
  });
});

describe("requests from outside", () => {
  it("reach only sign-in, the Google callback and sign-out", async () => {
    const handler = vi.fn(async () => new Response());
    const allowed: string[] = [];
    for (const endpoint of Object.values(open.api) as { path?: string; options?: { method?: string | string[] } }[]) {
      if (!endpoint.path) continue;
      for (const method of [endpoint.options?.method ?? "GET"].flat()) {
        const path = endpoint.path.replace(":id", "google");
        const { status } = await handleAuthRequest({ handler } as unknown as Auth, new Request(`${ORIGIN}/api/auth${path}`, { method }));
        if (status !== 404) allowed.push(`${method} ${path}`);
      }
    }
    expect(allowed.sort()).toEqual(["GET /callback/google", "POST /sign-in/social", "POST /sign-out"]);
    for (const path of ["//sign-up/email", "/sign-in/social/", "/callback/google/../../sign-up/email", "/sign-in%2Fsocial"]) {
      expect((await handleAuthRequest({ handler } as unknown as Auth, post(path, {}))).status, path).toBe(404);
    }
  });
  it("are refused from other sites, to other sites, with a ready-made token, and when there are too many", async () => {
    const start = (body: object, headers?: Record<string, string>) => handleAuthRequest(open, post("/sign-in/social", { provider: "google", ...body }, headers));
    expect((await start({ callbackURL: "https://evil.example/" })).status).toBe(403);
    expect((await start({}, { origin: "https://evil.example", cookie: "a=b" })).status).toBe(403);
    expect((await start({ idToken: { token: "x.y.z" } })).ok).toBe(false);
    const statuses: number[] = [];
    for (let i = 0; i < 12; i++) statuses.push((await start({}, { "x-forwarded-for": "198.51.100.9" })).status);
    expect(statuses.filter((status) => status === 429)).toHaveLength(2);
    expect((await start({}, { "x-forwarded-for": "198.51.100.10" })).status).toBe(200);
  });
});

describe("settings", () => {
  const env = { BETTER_AUTH_URL: ORIGIN, BETTER_AUTH_SECRET: "s".repeat(32), GOOGLE_CLIENT_ID: "i", GOOGLE_CLIENT_SECRET: "g" };
  it("must be complete and safe", () => {
    expect(readAuthSettings(env).baseURL).toBe(ORIGIN);
    expect(readAuthSettings({ ...env, BETTER_AUTH_URL: "http://localhost:3000/" }).baseURL).toBe("http://localhost:3000");
    for (const name of Object.keys(env)) expect(() => readAuthSettings({ ...env, [name]: " " }), name).toThrow(name);
    for (const url of ["http://planner.example", "https://planner.example/x", "planner"]) expect(() => readAuthSettings({ ...env, BETTER_AUTH_URL: url }), url).toThrow("https");
    expect(() => readAuthSettings({ ...env, BETTER_AUTH_SECRET: "short" })).toThrow("32");
  });
});
