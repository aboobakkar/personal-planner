import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { sessions, users } from "@/db/auth-schema";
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
const openPlanner = vi.hoisted(() => vi.fn());
vi.mock("@/db/connect", async (original) => {
  const real = await original<typeof import("@/db/connect")>();
  // Counts only the single-user planner's own connection, which is the one opened without arguments.
  return { ...real, connect: async (url?: string, options?: Parameters<typeof real.connect>[1]) => (!url && !options ? openPlanner() : real.connect(url, options)) };
});

const { currentUser, getAuth, requirePlanner, requireUser } = await import("@/lib/auth");
const { logout } = await import("@/app/session-actions");
const { getDb } = await import("@/db");
const actions = await import("@/app/actions");
const { getOptions } = await import("@/db/options");

const [LOGIN, WELCOME] = ["REDIRECT /login", "REDIRECT /welcome"];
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
  openPlanner.mockClear();
  vi.unstubAllEnvs();
});

describe("requireUser", () => {
  it("gives the person the session belongs to, whatever else the request says", async () => {
    const [b, a] = [await signIn("b@example.com"), await signIn("a@example.com")];
    for (const name of ["x-user-id", "x-user", "authorization", "x-middleware-subrequest"]) request.headers.set(name, b.userId);
    expect(await requireUser()).toEqual({ id: a.userId, name: "a@example.com", email: "a@example.com", role: "member" });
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
    await signIn();
    vi.spyOn(console, "error").mockImplementation(() => {});
    await admin.execute("alter table sessions rename to sessions_away");
    try {
      const error = await requireUser().catch((e: Error) => e);
      expect(error).toBeInstanceOf(Error);
      expect((error as Error).message).not.toContain("REDIRECT");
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

describe("the planner, until its data is separated by user", () => {
  const all = Object.entries(actions) as [string, () => Promise<unknown>][];
  const doors: [string, () => Promise<unknown>][] = [...all, ["getDb", getDb], ["getOptions", getOptions], ["requirePlanner", requirePlanner]];
  it.each(doors)("%s is closed to visitors and to signed-in people", async (_, run) => {
    await expect(run()).rejects.toThrow(LOGIN);
    await signIn();
    await expect(run()).rejects.toThrow(WELCOME);
    expect(openPlanner).not.toHaveBeenCalled();
  });
  it("cannot be opened by one setting, and never on Vercel", async () => {
    expect(all.length).toBeGreaterThan(20);
    await signIn();
    const set = (test: string, dir: string, vercel: string) => {
      vi.stubEnv("PLANNER_UNSCOPED_TEST", test);
      vi.stubEnv("PLANNER_TEST_DB", dir);
      vi.stubEnv("VERCEL", vercel);
    };
    for (const values of [["1", "", ""], ["", "memory://", ""], ["1", "memory://", "1"], ["true", "memory://", ""]] as const) {
      set(values[0], values[1], values[2]);
      await expect(getDb(), values.join()).rejects.toThrow(WELCOME);
    }
    set("1", "memory://", "");
    expect((await requirePlanner()).email).toBe("a@example.com");
  });
});
