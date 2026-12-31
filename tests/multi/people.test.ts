import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { invites, rateLimits, sessions, users } from "@/db/auth-schema";
import { addInvite } from "@/db/invites";
import { addUser, admin, auth as db, code, empty, invite, rows, signUp } from "./setup";

// Everything here runs as the restricted sign-in role, except where it says admin.
const [NOT_INVITED, ROLE, OWNER, BLOCKED, UNIQUE, CHECK] = ["INV01", "INV02", "OWN01", "ACC01", "23505", "23514"];
const DENIED = "42501";
const hour = 3_600_000;
const from = (ms: number) => new Date(Date.now() + ms);
const session = (userId: string, expiresAt = from(hour)) => db.insert(sessions).values({ userId, token: crypto.randomUUID(), expiresAt });
const everyone = () => db.select().from(users);

beforeEach(empty);

describe("invites", () => {
  it("let one person in, once", async () => {
    await invite("a@example.com");
    const id = await signUp("a@example.com");
    expect(await db.select().from(invites)).toMatchObject([{ acceptedBy: id, acceptedAt: expect.any(Date) }]);
    await db.delete(users);
    expect(await code(signUp("a@example.com"))).toBe(NOT_INVITED);
  });
  it.each([
    ["nobody was invited", async () => {}],
    ["someone else was invited", () => invite("b@example.com")],
    ["it has expired", () => invite("a@example.com", { expiresAt: from(-1000) })],
    ["it was revoked", () => invite("a@example.com", { revokedAt: new Date() })],
  ])("refuse when %s", async (_, prepare) => {
    await prepare();
    expect(await code(signUp("a@example.com"))).toBe(NOT_INVITED);
    expect(await everyone()).toEqual([]);
  });
  it("refuse an unverified address and stay open", async () => {
    await invite("a@example.com");
    expect(await code(signUp("a@example.com", { emailVerified: false }))).toBe(NOT_INVITED);
    await signUp("a@example.com");
  });
  it("are given back when creating the account fails later on", async () => {
    await invite("a@example.com");
    await db.transaction(async (tx) => {
      await tx.insert(users).values({ email: "a@example.com", name: "A", emailVerified: true });
      throw new Error("later step");
    }).catch(() => {});
    expect(await db.select().from(invites)).toMatchObject([{ acceptedAt: null, acceptedBy: null }]);
    await signUp("a@example.com");
  });
  it("cannot be used twice at the same moment", async () => {
    await invite("a@example.com");
    const results = await Promise.all(Array.from({ length: 10 }, () => code(signUp("a@example.com"))));
    expect(results.filter((result) => result === "no error")).toHaveLength(1);
    expect(await everyone()).toHaveLength(1);
  });
  it("last 14 days unless told otherwise, one open invite per address", async () => {
    await invite("a@example.com");
    const [{ days }] = await rows<{ days: number }>(sql`select round(extract(epoch from expires_at - now()) / 86400)::int days from invites`);
    expect(days).toBe(14);
    expect(await code(invite("a@example.com"))).toBe(UNIQUE);
    await db.update(invites).set({ revokedAt: new Date() });
    await invite("a@example.com");
    expect(await code(invite("B@Example.com"))).toBe(CHECK);
  });
  it("can be made and renewed by hand, for the one owner too", async () => {
    await expect(addInvite(admin, "nobody")).rejects.toThrow("not an email");
    await addInvite(admin, " A@Example.com ", "owner");
    await db.update(invites).set({ expiresAt: from(-hour) });
    await addInvite(admin, "a@example.com", "owner");
    await signUp("a@example.com");
    expect(await db.select({ role: users.role }).from(users)).toEqual([{ role: "owner" }]);
    await expect(addInvite(admin, "a@example.com")).rejects.toThrow("already has an account");
    await expect(addInvite(admin, "b@example.com", "owner")).rejects.toThrow("already an owner");
    expect(await code(addInvite(db, "b@example.com", "member"))).toBe("no error");
  });
  it("disappear with the account, so that no address is left behind", async () => {
    const id = await addUser("a@example.com");
    await db.delete(users).where(eq(users.id, id));
    expect(await db.select().from(invites)).toEqual([]);
  });
});

describe("the owner", () => {
  it("comes from an owner invite only, and there is one", async () => {
    await invite("m@example.com");
    expect(await code(signUp("m@example.com", { role: "owner" }))).toBe(ROLE);
    await addUser("o@example.com", "owner");
    expect(await db.select({ role: users.role }).from(users)).toEqual([{ role: "owner" }]);
    expect(await code(addUser("o2@example.com", "owner"))).toBe(UNIQUE);
    const member = await signUp("m@example.com");
    expect(await code(admin.update(users).set({ role: "owner" }).where(eq(users.id, member)))).toBe(UNIQUE);
  });
  it("cannot be made by the app: not by changing a role, and not by inviting one", async () => {
    const member = await addUser("m@example.com");
    expect(await code(db.update(users).set({ role: "owner" }).where(eq(users.id, member)))).toBe(DENIED);
    expect(await code(invite("x@example.com", { role: "owner" }))).toBe(DENIED);
    await invite("x@example.com");
    expect(await code(db.update(invites).set({ role: "owner" }))).toBe(DENIED);
    expect(await code(db.update(invites).set({ email: "y@example.com" }))).toBe(DENIED);
  });
  it("cannot be deleted, disabled or demoted, but can change their name", async () => {
    const owner = await addUser("o@example.com", "owner");
    await addUser("m@example.com");
    expect(await code(db.delete(users).where(eq(users.id, owner)))).toBe(OWNER);
    expect(await code(db.delete(users))).toBe(OWNER);
    expect(await code(db.update(users).set({ disabledAt: new Date() }))).toBe(OWNER);
    expect(await code(db.update(users).set({ role: "member" }).where(eq(users.id, owner)))).toBe(DENIED);
    expect(await code(admin.update(users).set({ role: "member" }).where(eq(users.id, owner)))).toBe(OWNER);
    await db.update(users).set({ name: "New name" }).where(eq(users.id, owner));
    expect(await everyone()).toHaveLength(2);
  });
});

describe("a disabled account", () => {
  it("loses its sessions at once and gets no new ones until it is enabled again", async () => {
    const [a, b] = [await addUser("a@example.com"), await addUser("b@example.com")];
    for (const id of [a, a, b]) await session(id);
    await db.update(users).set({ disabledAt: new Date() }).where(eq(users.id, a));
    expect(await db.select({ user: sessions.userId }).from(sessions)).toEqual([{ user: b }]);
    expect(await code(session(a))).toBe(BLOCKED);
    await db.update(users).set({ disabledAt: null }).where(eq(users.id, a));
    expect(await code(session(a))).toBe("no error");
  });
});

describe("old records", () => {
  it("of ended sessions and visitors' addresses are cleared", async () => {
    const a = await addUser("a@example.com");
    await session(a, from(-hour));
    await session(a);
    expect(await db.select().from(sessions)).toHaveLength(1);
    const limit = (key: string, lastRequest: number) => db.insert(rateLimits).values({ key, count: 1, lastRequest });
    await limit("old", Date.now() - 25 * hour);
    await limit("recent", Date.now() - 23 * hour);
    await limit("new", Date.now());
    expect((await db.select({ key: rateLimits.key }).from(rateLimits)).map((row) => row.key).sort()).toEqual(["new", "recent"]);
  });
});
