import { eq, getTableName, is, sql } from "drizzle-orm";
import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it } from "vitest";
import * as old from "@/db/schema";
import * as planner from "@/db/planner-schema";
import { users } from "@/db/auth-schema";
import { setUpAccount, STARTER_OPTIONS } from "@/db/starter";
import { addUser, code, db, empty, migrate, rows } from "./setup";

const [UNIQUE, FK, CHECK, MISSING] = ["23505", "23503", "23514", "23502"];
const tablesIn = (schema: object) => (Object.values(schema) as unknown[]).filter((value): value is PgTable => is(value, PgTable));
const tables = tablesIn(planner);
const YEAR = 2027;

let a: string, b: string;
beforeEach(async () => {
  await empty();
  [a, b] = [await addUser("a@example.com"), await addUser("b@example.com")];
  for (const id of [a, b]) await db.transaction((tx) => setUpAccount(tx, id, { year: YEAR }));
});

/** One row in every planner table. */
async function fill(userId: string) {
  const [habit] = await db.insert(planner.habits).values({ userId, name: "Walk" }).returning();
  const [goal] = await db.insert(planner.goals).values({ userId, year: YEAR, title: "Goal" }).returning();
  const date = "2027-02-01";
  await db.insert(planner.tasks).values({ userId, title: "Task", dueDate: date, isPriority: true });
  await db.insert(planner.habitLogs).values({ userId, habitId: habit.id, date });
  await db.insert(planner.goalSubtasks).values({ userId, goalId: goal.id, title: "Step" });
  await db.insert(planner.pointEvents).values({ userId, source: "review:2027-02", points: 50, date });
  await db.insert(planner.journal).values({ userId, date, title: "Day" });
  await db.insert(planner.content).values({ userId, title: "Idea" });
  await db.insert(planner.transactions).values({ userId, date, kind: "Expense", category: "Food", amount: 100 });
  await db.insert(planner.healthLogs).values({ userId, date });
  await db.insert(planner.reviews).values({ userId, month: "2027-02" });
  await db.insert(planner.events).values({ userId, title: "Event", date });
  await db.insert(planner.monthPlans).values({ userId, month: "2027-02", theme: "Focus" });
  await db.insert(planner.visionItems).values({ userId, title: "Dream" });
  return { habit: habit.id, goal: goal.id };
}
const countAll = async (userId: string) =>
  Object.fromEntries<number>(await Promise.all(tables.map(async (table) => [getTableName(table), (await rows<{ n: number }>(sql`select count(*)::int n from ${table} where user_id = ${userId}`))[0].n] as const)));

describe("every planner table", () => {
  it("is in the database, and holds at least what the current app stores", async () => {
    const inDatabase = (await rows<{ name: string }>(sql`select tablename as name from pg_tables where schemaname = 'public'`)).map((row) => row.name);
    const next = new Map(tables.map((table) => [getTableName(table), getTableConfig(table)]));
    expect(inDatabase).toEqual(expect.arrayContaining([...next.keys()]));
    for (const table of tablesIn(old)) {
      if (getTableName(table) === "settings") continue; // now preferences, planning_years and rate_limits
      const columns = next.get(getTableName(table))?.columns.map((column) => column.name);
      expect(columns, getTableName(table)).toEqual(expect.arrayContaining(getTableConfig(table).columns.map((column) => column.name)));
    }
  });

  it.each(tables.map((table) => [getTableName(table), table] as const))("%s belongs to a user in every rule", (_, table) => {
    const { columns, foreignKeys, indexes, uniqueConstraints, primaryKeys } = getTableConfig(table);
    const owner = columns.find((column) => column.name === "user_id");
    expect(owner?.notNull).toBe(true);

    const references = foreignKeys.map((key) => ({ ...key.reference(), onDelete: key.onDelete }));
    expect(references.filter((ref) => ref.foreignTable === users).map((ref) => [ref.columns.map((c) => c.name), ref.onDelete])).toEqual([[["user_id"], "cascade"]]);
    // A link to anything else carries the user with it.
    for (const ref of references.filter((ref) => ref.foreignTable !== users)) {
      expect([ref.columns[0].name, ref.foreignColumns[0].name]).toEqual(["user_id", "user_id"]);
    }

    const first = (column: unknown) => (column as { name?: string }).name;
    const rules = [...uniqueConstraints.map((rule) => rule.columns), ...primaryKeys.map((key) => key.columns), ...indexes.map((i) => i.config.columns)];
    for (const rule of rules) expect(first(rule[0])).toBe("user_id");
    expect(columns.filter((column) => column.primary).every((column) => ["id", "user_id"].includes(column.name))).toBe(true);
    expect(columns.filter((column) => column.isUnique)).toEqual([]);
    // Finding a person's rows never needs to read everyone's.
    expect(rules.length > 0 || owner?.primary).toBe(true);
  });
});

describe("two users", () => {
  it("can hold the same dates, months, names and points without getting in each other's way", async () => {
    await fill(a);
    await fill(b);
    const [ofA, ofB] = [await countAll(a), await countAll(b)];
    expect(ofA).toEqual(ofB);
    expect(Object.values(ofA).every((n) => n > 0)).toBe(true);
  });
  it("cannot attach anything to each other's habits, goals or years", async () => {
    const { habit, goal } = await fill(a);
    expect(await code(db.insert(planner.habitLogs).values({ userId: b, habitId: habit, date: "2027-02-02" }))).toBe(FK);
    expect(await code(db.insert(planner.goalSubtasks).values({ userId: b, goalId: goal, title: "x" }))).toBe(FK);
    expect(await code(db.update(planner.goalSubtasks).set({ userId: b }).where(eq(planner.goalSubtasks.userId, a)))).toBe(FK);
    await db.insert(planner.planningYears).values({ userId: a, year: 2028 });
    expect(await code(db.insert(planner.goals).values({ userId: b, year: 2028, title: "x" }))).toBe(FK);
  });
  it("lose only their own data when an account is deleted", async () => {
    await fill(a);
    await fill(b);
    const before = await countAll(b);
    await db.delete(users).where(eq(users.id, a));
    expect(Object.values(await countAll(a)).every((n) => n === 0)).toBe(true);
    expect(await countAll(b)).toEqual(before);
  });
});

describe("one user", () => {
  it("cannot have two of what there is one of", async () => {
    await fill(a);
    const date = "2027-02-01";
    expect(await code(db.insert(planner.healthLogs).values({ userId: a, date }))).toBe(UNIQUE);
    expect(await code(db.insert(planner.reviews).values({ userId: a, month: "2027-02" }))).toBe(UNIQUE);
    expect(await code(db.insert(planner.monthPlans).values({ userId: a, month: "2027-02", theme: "x" }))).toBe(UNIQUE);
    expect(await code(db.insert(planner.pointEvents).values({ userId: a, source: "review:2027-02", points: 1, date }))).toBe(UNIQUE);
    expect(await code(db.insert(planner.plannerOptions).values({ userId: a, groupKey: "goal_area", label: "CAREER" }))).toBe(UNIQUE);
  });
  it("has one open priority, not counting finished or deleted ones", async () => {
    const add = (values: Partial<typeof planner.tasks.$inferInsert> = {}) => db.insert(planner.tasks).values({ userId: a, title: "x", dueDate: "2027-02-01", isPriority: true, ...values });
    await add({ done: true });
    await add({ deletedAt: new Date() });
    await add();
    expect(await code(add())).toBe(UNIQUE);
  });
  it("can plan several years, and keeps a year that is in use", async () => {
    await db.insert(planner.planningYears).values({ userId: a, year: 2028, word: "Brave" });
    await db.update(planner.preferences).set({ activeYear: 2028 }).where(eq(planner.preferences.userId, a));
    await db.insert(planner.goals).values({ userId: a, year: 2027, title: "Goal" });
    expect(await code(db.delete(planner.planningYears).where(eq(planner.planningYears.userId, a)))).toBe(FK);
    expect(await code(db.update(planner.preferences).set({ activeYear: 2040 }).where(eq(planner.preferences.userId, a)))).toBe(FK);
  });
  it("cannot store rows without an owner or with impossible values", async () => {
    expect(await code(db.execute(sql`insert into tasks (title, due_date) values ('x', '2027-01-01')`))).toBe(MISSING);
    expect(await code(db.insert(planner.reviews).values({ userId: a, month: "2027-13" }))).toBe(CHECK);
    expect(await code(db.execute(sql`update preferences set theme = 'pink' where user_id = ${a}`))).toBe(CHECK);
    expect(await code(db.update(planner.preferences).set({ currency: "rupees" }).where(eq(planner.preferences.userId, a)))).toBe(CHECK);
  });
});

describe("a new account", () => {
  it("starts with its own copy of the choices, once", async () => {
    const mine = () => db.select().from(planner.plannerOptions).where(eq(planner.plannerOptions.userId, a));
    expect(await mine()).toHaveLength(Object.values(STARTER_OPTIONS).flat().length);
    await db.delete(planner.plannerOptions).where(eq(planner.plannerOptions.userId, a));
    await db.transaction((tx) => setUpAccount(tx, a, { year: 2030 }));
    expect(await mine()).toEqual([]);
    expect(await db.select().from(planner.plannerOptions).where(eq(planner.plannerOptions.userId, b))).not.toEqual([]);
  });
  it("starts with the same choices as the current app", async () => {
    // drizzle/0002 added them and 0003 renamed two of the content statuses.
    const { readFileSync } = await import("node:fs");
    const inOldApp = [...readFileSync("drizzle/0002_planner_options.sql", "utf8").matchAll(/\('(\w+)', '([^']+)', \d+\)/g)].map(([, group, label]) => `${group}:${{ Scheduled: "Ready", Published: "Posted" }[label] ?? label}`);
    expect(Object.entries(STARTER_OPTIONS).flatMap(([group, labels]) => labels.map((label) => `${group}:${label}`))).toEqual(inOldApp);
  });
});

it("running the migrations again changes nothing", async () => {
  const history = () => rows(sql`select * from drizzle.__drizzle_migrations`);
  const before = await history();
  await migrate();
  expect(await history()).toEqual(before);
});
