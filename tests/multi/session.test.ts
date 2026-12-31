import { inspect } from "node:util";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { sessions, users } from "@/db/auth-schema";
import { goals } from "@/db/planner-schema";
import { sessionFor } from "../session";
import { admin, app, auth as db, empty } from "./setup";

// The app uses the same restricted connections as these tests.
(globalThis as unknown as { multiUserConnections: unknown }).multiUserConnections = Promise.resolve({ planner: app, auth: db });

/** What the browser sends. */
const request = { headers: new Map<string, string>(), set: [] as { name: string; value: string; secure?: boolean; maxAge?: number }[] };
vi.mock("next/headers", () => ({
  headers: async () => ({ get: (name: string) => request.headers.get(name) ?? null }),
  cookies: async () => ({ get: () => undefined, set: (name: string, value: string, options: object) => void request.set.push({ name, value, ...options }) }),
}));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/cache", () => ({ refresh: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
}));
const { currentUser, getAuth, requireUser } = await import("@/lib/auth");
const { logout } = await import("@/app/session-actions");
const { asUser } = await import("@/db/planner");
const actions = await import("@/app/actions");

const LOGIN = "REDIRECT /login";
const as = (cookie: string) => void request.headers.set("cookie", cookie);
async function signIn(email = "a@example.com") {
  const session = await sessionFor(await getAuth(), db, email);
  as(`${session.name}=${session.value}`);
  return session;
}

beforeEach(async () => {
  await empty();
  request.headers.clear();
  request.set = [];
});

describe("requireUser", () => {
  it("gives the person the session belongs to, whatever else the request says", async () => {
    const [b, a] = [await signIn("b@example.com"), await signIn("a@example.com")];
    for (const name of ["x-user-id", "x-user", "authorization", "x-middleware-subrequest"]) request.headers.set(name, b.userId);
    expect(await requireUser()).toEqual({ id: a.userId, name: "a@example.com", email: "a@example.com", role: "member", sessionId: expect.any(String), recentlySignedIn: true });
    expect(requireUser).toHaveLength(0);
  });
  it("refuses requests without a real session", async () => {
    const { name, value, token } = await signIn();
    const other = await sessionFor(await getAuth(), db, "b@example.com");
    const signature = value.slice(value.indexOf("."));
    for (const cookie of [
      "",
      `${name}=`,
      `${name}=${token}`, // not signed
      `${name}=${token}.AAAA`,
      `${name}=${other.token}${signature}`, // someone else's session with our signature
      `other=${value}`,
      `planner_session=1893456000.${"a".repeat(64)}; planner_device=1893456000.${"a".repeat(64)}`, // the old PIN's cookies
    ]) {
      as(cookie);
      await expect(requireUser(), cookie).rejects.toThrow(LOGIN);
    }
    as(`${name}=${value}`);
    expect(await currentUser()).not.toBeNull();
  });
  it("stops at once for ended sessions and disabled or deleted accounts", async () => {
    let { userId } = await signIn();
    await db.update(sessions).set({ expiresAt: new Date(Date.now() - 1000) });
    await expect(requireUser()).rejects.toThrow(LOGIN);
    ({ userId } = await signIn());
    await db.update(users).set({ disabledAt: new Date() }).where(eq(users.id, userId));
    await expect(requireUser()).rejects.toThrow(LOGIN);
    await db.update(users).set({ disabledAt: null });
    await expect(requireUser()).rejects.toThrow(LOGIN); // the old session does not come back
    await signIn();
    await db.delete(users).where(eq(users.id, userId));
    await expect(requireUser()).rejects.toThrow(LOGIN);
  });
  it("refuses a disabled account even if a session were left behind", async () => {
    await signIn();
    await admin.execute("alter table users disable trigger end_sessions");
    try {
      await db.update(users).set({ disabledAt: new Date() });
      expect(await db.select().from(sessions)).toHaveLength(1);
      await expect(requireUser()).rejects.toThrow(LOGIN);
    } finally {
      await admin.execute("alter table users enable trigger end_sessions");
    }
  });
  it("treats a database problem as an error, not as a visitor", async () => {
    const { token } = await signIn();
    vi.spyOn(console, "error").mockImplementation(() => {});
    await admin.execute("alter table sessions rename to sessions_away");
    try {
      const error = await requireUser().catch((e: Error) => e);
      expect(error).toBeInstanceOf(Error);
      expect((error as Error).message).not.toContain("REDIRECT");
      expect(inspect(error, { depth: 9 }) + inspect(vi.mocked(console.error).mock.calls, { depth: 9 })).not.toContain(token);
    } finally {
      await admin.execute("alter table sessions_away rename to sessions");
      vi.restoreAllMocks();
    }
  });
});

it("signing out ends this session only, and removes the cookie", async () => {
  const phone = await signIn();
  const laptop = await signIn();
  await expect(logout()).rejects.toThrow(LOGIN);
  expect((await db.select({ token: sessions.token }).from(sessions)).map((row) => row.token)).toEqual([phone.token]);
  expect(request.set).toMatchObject([{ name: laptop.name, value: "", maxAge: 0 }]);
  await expect(requireUser()).rejects.toThrow(LOGIN); // a copy of the cookie is worthless
  request.headers.clear();
  await expect(logout()).rejects.toThrow(LOGIN);
});

describe("the planner", () => {
  it.each([...Object.entries(actions), ["asUser", () => asUser(async () => {})]] as [string, () => Promise<unknown>][])("%s is closed without a session, before anything is read", async (_, run) => {
    const opened = vi.spyOn(app, "transaction");
    await expect(run()).rejects.toThrow(LOGIN);
    as("better-auth.session_token=made.up; planner_session=1893456000.aaaa");
    await expect(run()).rejects.toThrow(LOGIN);
    expect(opened).not.toHaveBeenCalled();
    opened.mockRestore();
  });
  it("does not repeat what people typed when the database reports a problem", async () => {
    await signIn();
    const error = await asUser(({ tx, userId }) => tx.insert(goals).values({ userId, year: 1999, title: "my secret" })).catch((e: Error) => e);
    expect(inspect(error)).toContain("23503");
    expect(inspect(error)).not.toMatch(/my secret|a@example/);
  });
});
