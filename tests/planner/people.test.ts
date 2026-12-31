import { readFileSync } from "node:fs";
import { eq, getTableName, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as tables from "@/db/auth-schema";
import * as planner from "@/db/planner-schema";
import { setUpAccount } from "@/db/starter";
import { describeDevice } from "@/lib/device";
import { DEFAULT_CATEGORIES } from "@/lib/starters";
import { addUser, admin, auth, fill, rows, tables as plannerTables, tablesIn, YEAR } from "../multi/setup";
import { request, reset, signInAs } from "./setup";

const own = await import("@/app/account-actions");
const owner = await import("@/app/admin-actions");
const { completeWelcome } = await import("@/app/actions");
const { GET } = await import("@/app/export/route");
const { getDevices, getOverview } = await import("@/db/people");
const { getProfile } = await import("@/db/planner");
const { currentUser } = await import("@/lib/auth");

const [BOSS, ANN, BOB] = ["boss@example.com", "ann@example.com", "bob@example.com"];
let boss: string, ann: string, bob: string;
beforeEach(async () => {
  await reset();
  boss = await addUser(BOSS, "owner");
  [ann, bob] = [await signInAs(ANN), await signInAs(BOB)];
});
/** The database's clock is the real one, so tests about "now" use it too. */
const realTime = () => vi.setSystemTime(vi.getRealSystemTime());
/** One row in every planner table. */
const plan = async (id: string) => (await setUpAccount(admin, id, { year: YEAR }), await fill(id));
const count = async (name: string, where = sql`true`) => (await rows<{ n: number }>(sql`select count(*)::int n from ${sql.identifier(name)} where ${where}`))[0].n;
const user = async (id: string) => (await admin.select().from(tables.users).where(eq(tables.users.id, id)))[0];
const outcome = (run: Promise<unknown>) => run.then(() => "done", (error: Error) => error.message);

describe("welcome page", () => {
  const choices = { name: "Annie", year: 2028, word: "Brave", currency: "EUR", timeZone: "Europe/Paris", habits: ["10 min reading", "made up"], categories: ["Travel", "Health", "made up"] };
  const areas = async (id: string) => (await rows<{ label: string }>(sql`select label from planner_options where user_id = ${id} and group_key = 'goal_area' order by sort_order`)).map((row) => row.label);

  it("sets up the caller's own planner, once, from what is offered", async () => {
    await getProfile();
    await signInAs(ANN);
    expect(await completeWelcome(choices)).toEqual({});
    expect(await getProfile()).toMatchObject({ name: "Annie", year: 2028, word: "Brave", currency: "EUR", timeZone: "Europe/Paris", onboarded: true });
    expect(await areas(ann)).toEqual(["Health", "Travel"]);
    const habits = () => rows(sql`select user_id, name from habits`);
    expect(await habits()).toEqual([{ user_id: ann, name: "10 min reading" }]);
    // Sent twice, or by a second tab.
    await completeWelcome({ ...choices, name: "Other" });
    expect(await habits()).toHaveLength(1);
    expect((await getProfile()).name).toBe("Annie");
    await signInAs(BOB);
    expect(await getProfile()).toMatchObject({ onboarded: false, currency: "INR" });
    expect(await areas(bob)).toEqual(DEFAULT_CATEGORIES);
  });
  it("can be skipped, and refuses nonsense without finishing", async () => {
    for (const wrong of [{ year: 1 }, { currency: "toString" }, { timeZone: "Mars/Base" }]) expect(await completeWelcome({ ...choices, ...wrong })).toHaveProperty("error");
    expect((await getProfile()).onboarded).toBe(false);
    expect(await completeWelcome(null)).toEqual({});
    expect(await getProfile()).toMatchObject({ onboarded: true, year: 2027, currency: "INR" });
    expect(await areas(bob)).toEqual(DEFAULT_CATEGORIES);
  });
});

/** One entry for every action of the owner, aimed at Ann. */
const OWNER_ACTIONS: Record<keyof typeof owner, () => Promise<unknown>> = {
  inviteMember: () => owner.inviteMember("new@example.com", 14),
  revokeInvite: async () => owner.revokeInvite((await admin.select().from(tables.invites).where(eq(tables.invites.email, "open@example.com")))[0].id),
  setDisabled: () => owner.setDisabled(ann, true),
  endSessionsOf: () => owner.endSessionsOf(ann),
  setFeedbackHandled: async () => owner.setFeedbackHandled((await admin.select().from(tables.feedback))[0].id, true),
  removeAccount: () => owner.removeAccount(ann, ANN),
};
const state = async () => JSON.stringify(await Promise.all(["users", "sessions", "invites", "feedback"].map((name) => rows(sql`select to_jsonb(t) - 'last_active_on' - 'updated_at' as row from ${sql.identifier(name)} t order by id`))));

describe("the admin page", () => {
  beforeEach(async () => {
    await auth.insert(tables.invites).values({ email: "open@example.com" });
    await auth.insert(tables.feedback).values({ userId: ann, message: "ann-feedback" });
  });
  it("has every action covered here", () => expect(Object.keys(OWNER_ACTIONS).sort()).toEqual(Object.keys(owner).sort()));

  it.each(Object.keys(OWNER_ACTIONS) as (keyof typeof owner)[])("%s works for the owner only", async (name) => {
    const before = await state();
    expect(await outcome(OWNER_ACTIONS[name]())).toBe("NOT FOUND"); // Bob, a member
    await auth.delete(tables.sessions).where(eq(tables.sessions.userId, bob));
    const ended = await state();
    expect(await outcome(OWNER_ACTIONS[name]())).toBe("REDIRECT /login"); // his ended session
    request.cookies = new Map();
    expect(await outcome(OWNER_ACTIONS[name]())).toBe("REDIRECT /login");
    expect(await state()).toBe(ended);
    expect(before).not.toBe(ended);
    await signInAs(BOSS);
    const signedIn = await state();
    expect(await outcome(OWNER_ACTIONS[name]())).toBe("done");
    expect(await state()).not.toBe(signedIn);
  });

  it("is not found by members, and shows the owner accounts but nothing anyone planned", async () => {
    await plan(ann);
    await admin.update(planner.tasks).set({ title: "ann-secret" });
    const { default: AdminPage } = await import("@/app/(app)/admin/page");
    expect(await outcome(AdminPage())).toBe("NOT FOUND");
    expect(await outcome(getOverview())).toBe("NOT FOUND");
    await signInAs(BOSS);
    const overview = await getOverview();
    expect(Object.keys(overview)).toEqual(["people", "invites", "messages"]);
    expect(Object.keys(overview.people[0]).sort()).toEqual(["disabledAt", "email", "id", "joined", "lastActiveOn", "name", "role"]);
    expect(overview.people.map((person) => person.email)).toEqual(expect.arrayContaining([ANN, BOB, BOSS]));
    expect(overview.invites.map((invite) => invite.email)).toEqual(["open@example.com"]);
    expect(overview.messages).toMatchObject([{ message: "ann-feedback", email: ANN }]);
    expect(JSON.stringify(overview)).not.toContain("secret");
  });

  it("leaves the owner's own account alone", async () => {
    await signInAs(BOSS);
    await owner.setDisabled(boss, true);
    await owner.endSessionsOf(boss);
    expect(await owner.removeAccount(boss, BOSS)).toHaveProperty("error");
    expect(await user(boss)).toMatchObject({ role: "owner", disabledAt: null });
    expect(await currentUser()).toMatchObject({ id: boss });
  });

  it("invites for the chosen time, refuses mistakes, and can take an invite back", async () => {
    await signInAs(BOSS);
    expect(await owner.inviteMember(" New@Example.com ", 7)).toEqual({});
    const [invited] = await rows<{ role: string; days: number }>(sql`select role, round(extract(epoch from expires_at - now()) / 86400)::int days from invites where email = 'new@example.com'`);
    expect(invited).toEqual({ role: "member", days: 7 });
    for (const [email, days] of [["nonsense", 7], ["a@example.com", 0], ["a@example.com", 1000], ["a@example.com", NaN], [`${"a".repeat(300)}@example.com`, 7]] as const) expect(await owner.inviteMember(email, days), email).toHaveProperty("error");
    const [{ id }] = await admin.select().from(tables.invites).where(eq(tables.invites.email, "new@example.com"));
    await owner.revokeInvite(id);
    expect(await outcome(auth.insert(tables.users).values({ email: "new@example.com", name: "New", emailVerified: true }))).not.toBe("done");
  });

  it("disabling signs someone out at once and keeps their data; enabling lets them back in", async () => {
    await plan(ann);
    await signInAs(ANN);
    const cookies = request.cookies;
    await signInAs(BOSS);
    await owner.setDisabled(ann, true);
    request.cookies = cookies;
    expect(await currentUser()).toBeNull();
    expect(await count("tasks")).toBe(1);
    expect(await outcome(signInAs(ANN))).not.toBe("done");
    await signInAs(BOSS);
    await owner.setDisabled(ann, false);
    expect(await outcome(signInAs(ANN))).toBe("done");
  });

  it("deletes an account only with its address typed", async () => {
    await signInAs(BOSS);
    for (const typed of ["", BOB, "ann"]) expect(await owner.removeAccount(ann, typed)).toHaveProperty("error");
    expect(await user(ann)).toBeDefined();
    expect(await owner.removeAccount(ann, " Ann@example.com")).toEqual({});
    expect(await user(ann)).toBeUndefined();
    expect(await user(bob)).toBeDefined();
  });
  it("does not reach for planner tables", () => {
    for (const file of ["db/people.ts", "app/admin-actions.ts", "app/account-actions.ts", "app/(app)/admin/page.tsx"]) expect(readFileSync(file, "utf8")).not.toMatch(/planner-schema|asUser|db\/planner"/);
  });
});

describe("a person's own account", () => {
  it("sends feedback, but not without end", async () => {
    realTime();
    await signInAs(BOB);
    for (const wrong of ["  ", "x".repeat(2001)]) expect(await own.sendFeedback(wrong)).toHaveProperty("error");
    for (let i = 0; i < 10; i++) expect(await own.sendFeedback(`note ${i}`)).toEqual({});
    expect(await own.sendFeedback("one more")).toHaveProperty("error");
    expect(await count("feedback", sql`user_id = ${bob}`)).toBe(10);
    await signInAs(ANN);
    expect(await own.sendFeedback("mine")).toEqual({});
  });

  it("shows its own devices only, and can sign out the others", async () => {
    realTime();
    await signInAs(BOB);
    const [annsSessions, before] = [await count("sessions", sql`user_id = ${ann}`), await getDevices()];
    expect(before.length).toBeGreaterThan(1);
    expect(before.filter((device) => device.current)).toHaveLength(1);
    expect(Object.keys(before[0]).sort()).toEqual(["current", "since", "userAgent"]); // no id or token
    await own.endOtherSessions();
    expect(await getDevices()).toMatchObject([{ current: true }]);
    expect(await count("sessions", sql`user_id = ${ann}`)).toBe(annsSessions);
  });

  it("exports everything it owns, from every table, and nothing of anyone else", async () => {
    realTime();
    for (const id of [ann, bob]) {
      await signInAs(id === ann ? ANN : BOB);
      await getProfile();
      await plan(id);
      await auth.insert(tables.feedback).values({ userId: id, message: `from ${id}` });
    }
    await admin.update(planner.tasks).set({ deletedAt: sql`now()` });
    await admin.update(planner.journal).set({ title: "ann-day" }).where(eq(planner.journal.userId, ann));
    const response = await GET();
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("content-disposition")).toMatch(/^attachment; filename="life-planner-\d{4}-\d\d-\d\d\.json"$/);
    const text = await response.text();
    const data = JSON.parse(text) as { account: Record<string, unknown>; planner: Record<string, unknown[]> };
    expect(Object.keys(data.planner).sort()).toEqual(plannerTables.map((table) => getTableName(table)).sort());
    for (const table of plannerTables) expect(data.planner[getTableName(table)], getTableName(table)).toHaveLength(await count(getTableName(table), sql`user_id = ${bob}`));
    for (const [name, list] of Object.entries(data.planner)) expect(list.length, name).toBeGreaterThan(0);
    expect(data.account).toMatchObject({ email: BOB, feedback: [{ message: `from ${bob}` }] });
    for (const hidden of [ann, ANN, "ann-day", "token"]) expect(text).not.toContain(hidden);
    // A new table about people has to be added to the export by hand, or be listed here as not about a person.
    expect(tablesIn(tables).map((table) => getTableName(table)).sort()).toEqual(["accounts", "deleted_accounts", "feedback", "invites", "rate_limits", "sessions", "users", "verifications"]);
  });

  it("is deleted only by itself, after a recent sign-in and with its address typed", async () => {
    await plan(ann);
    await plan(bob);
    const annsRows = await count("tasks", sql`user_id = ${ann}`);
    for (const typed of ["", ANN]) expect(await own.deleteAccount(typed)).toHaveProperty("error");
    await admin.update(tables.sessions).set({ createdAt: new Date(Date.now() - 11 * 60_000) });
    expect(await own.deleteAccount(BOB)).toEqual({ error: "Please sign in again first." });
    expect(await user(bob)).toBeDefined();
    await signInAs(BOB);
    expect(await outcome(own.deleteAccount(" Bob@example.com "))).toBe("REDIRECT /login?deleted=1");
    for (const name of [...plannerTables.map((table) => getTableName(table)), "sessions", "feedback"]) expect(await count(name, sql`user_id = ${bob}`), name).toBe(0);
    expect(await user(bob)).toBeUndefined();
    expect(await rows(sql`select id from deleted_accounts`)).toEqual([{ id: bob }]);
    expect(await count("tasks", sql`user_id = ${ann}`)).toBe(annsRows);
    expect([...request.cookies.values()]).toEqual([""]);
  });
  it("is not deleted when it is the owner's", async () => {
    await signInAs(BOSS);
    expect(await own.deleteAccount(BOSS)).toHaveProperty("error");
    expect(await user(boss)).toBeDefined();
  });

  it("does nothing at all without a session", async () => {
    await auth.delete(tables.sessions); // the cookie is still there
    const before = await state();
    for (const attempt of [() => own.sendFeedback("x"), own.endOtherSessions, () => own.deleteAccount(BOB), GET, getDevices, () => completeWelcome(null)]) expect(await outcome(attempt())).toBe("REDIRECT /login");
    expect(await state()).toBe(before);
    expect(Object.keys(own).sort()).toEqual(["deleteAccount", "endOtherSessions", "sendFeedback"]);
  });

  it("notes the day it was last active, not the time", async () => {
    await currentUser();
    expect((await user(bob)).lastActiveOn).toBe("2027-03-10");
    request.today = "2027-03-12";
    await currentUser();
    expect((await user(bob)).lastActiveOn).toBe("2027-03-12");
    expect((await user(ann)).lastActiveOn).toBeNull();
  });
});

it("devices have names people recognise", () => {
  expect(describeDevice("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0")).toBe("Edge on Windows");
  expect(describeDevice("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1")).toBe("Safari on iPhone");
  expect(describeDevice("Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36")).toBe("Chrome on Android");
  expect(describeDevice(null)).toBe("Unknown device");
});
