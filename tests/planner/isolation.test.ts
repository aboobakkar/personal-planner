import { readdirSync } from "node:fs";
import path from "node:path";
import { eq, getTableName, sql } from "drizzle-orm";
import { isValidElement, type ReactNode } from "react";
import { beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/db/planner-schema";
import { STARTER_OPTIONS } from "@/db/starter";
import { RESOURCES, type ResourceName } from "@/lib/resources";
import { admin, app, empty, rows, tables } from "../multi/setup";
import { plannerUses, request, signInAs } from "./setup";

const actions = await import("@/app/actions");

/**
 * Two people use every page and every action. Each test runs twice, because each lock must be enough on its own:
 * once with the restricted role, and once as administrator, whom row-level security does not stop.
 */
const DAY = "2027-02-10";
const MONTH = "2027-02";
const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [k, v] of Object.entries(values)) data.set(k, v);
  return data;
};
/** A valid form of every kind, with a word in it that shows whose it is. */
const RECORDS: Record<ResourceName, (who: string) => Record<string, string>> = {
  journal: (who) => ({ title: `${who}-journal`, date: DAY, mood: STARTER_OPTIONS.journal_mood[0], body: `${who}-body` }),
  goals: (who) => ({ title: `${who}-goal`, notes: `${who}-notes` }),
  content: (who) => ({ title: `${who}-idea`, status: "Idea", platform: "Blog" }),
  transactions: (who) => ({ kind: "Expense", amount: who === "ann" ? "7341.77" : "12", category: `${who}-category`, date: DAY }),
  healthLogs: (who) => ({ date: DAY, weight: "60", notes: `${who}-health` }),
  reviews: (who) => ({ month: MONTH, wins: `${who}-wins` }),
  events: (who) => ({ title: `${who}-event`, date: DAY }),
  monthPlans: (who) => ({ month: MONTH, theme: `${who}-theme` }),
  visionItems: (who) => ({ title: `${who}-dream`, caption: `${who}-caption` }),
};
const RESOURCE_TABLES = { journal: schema.journal, goals: schema.goals, content: schema.content, transactions: schema.transactions, healthLogs: schema.healthLogs, reviews: schema.reviews, events: schema.events, monthPlans: schema.monthPlans, visionItems: schema.visionItems };
const NAMES = Object.keys(RESOURCES) as ResourceName[];

/** Fills in every part of the planner through the app itself. */
async function live(who: string) {
  await actions.setName(`${who}-name`);
  await actions.setWord(`${who}-word`);
  await actions.addOption("goal_area", `${who}-area`);
  await actions.saveHabit(null, `${who}-habit`);
  await actions.addTask(`${who}-task`, "today", true);
  await actions.addTask(`${who}-gone`, "today");
  for (const name of NAMES) expect(await actions.saveRecord(name, null, form(RECORDS[name](who))), name).toEqual({});
}
type Ids = Record<"task" | "gone" | "habit" | "goal" | "subtask" | "option", number> & { records: Record<ResourceName, number> };
async function idsOf(userId: string): Promise<Ids> {
  const id = async (table: (typeof tables)[number], where = sql`true`) => (await rows<{ id: number }>(sql`select id from ${table} where user_id = ${userId} and ${where} order by id desc limit 1`))[0]?.id;
  const records = {} as Ids["records"];
  for (const name of NAMES) records[name] = await id(RESOURCE_TABLES[name]);
  return {
    records, task: await id(schema.tasks, sql`is_priority`), gone: await id(schema.tasks, sql`not is_priority`), habit: await id(schema.habits), goal: records.goals,
    subtask: await id(schema.goalSubtasks), option: await id(schema.plannerOptions),
  };
}
/** Everything one person has, in all 17 tables. */
async function snapshot(userId: string) {
  const found: Record<string, string[]> = {};
  for (const table of tables) found[getTableName(table)] = (await rows<{ row: object }>(sql`select to_jsonb(t) as row from ${table} t where user_id = ${userId}`)).map(({ row }) => JSON.stringify(row)).sort();
  return found;
}

const idOf = async (userId: string, title: string) => (await rows<{ id: number }>(sql`select id from tasks where user_id = ${userId} and title = ${title}`))[0].id;

let ann: string, bob: string, annIds: Ids;
const as = (who: "ann" | "bob" | "cam") => signInAs(`${who}@example.com`);
const welcomed = () => admin.update(schema.preferences).set({ onboardedAt: new Date(0) });
async function prepare() {
  plannerUses(app);
  await empty();
  request.today = DAY;
  for (const who of ["ann", "bob"] as const) {
    const id = await as(who);
    await live(who);
    const ids = await idsOf(id);
    await actions.addSubtask(ids.goal, `${who}-step`);
    await actions.toggleTask(ids.task, true);
    await actions.toggleHabit(ids.habit, true, DAY);
    await actions.deleteTask(ids.gone);
    if (who === "ann") [ann, annIds] = [id, await idsOf(id)];
    else bob = id;
  }
}

/** Everything a page would send to the browser: its text and all the data given to its components. */
async function contents(node: ReactNode | Promise<ReactNode>): Promise<string> {
  const found: string[] = [];
  const visit = (value: unknown) => {
    if (Array.isArray(value)) value.forEach(visit);
    else if (isValidElement(value)) visit(value.props);
    else if (value instanceof Date) found.push(value.toISOString());
    else if (value && typeof value === "object") Object.values(value).forEach(visit);
    else if (["string", "number", "boolean"].includes(typeof value)) found.push(String(value));
  };
  visit(await node);
  return found.join("\n");
}
type Page = (props: { searchParams: Promise<Record<string, string>> }) => Promise<ReactNode>;
/** Each page with something it must show to its owner. */
const PAGES: Record<string, string[]> = {
  "": ["name", "word", "task", "habit", "event"],
  journey: ["journal", "body"],
  goals: ["goal", "step", "area"],
  content: ["idea"],
  money: ["category"],
  health: ["habit", "health"],
  reset: ["wins"],
  calendar: ["event", "task"],
  year: ["theme"],
  vision: ["dream", "caption"],
  settings: ["name", "word", "area"],
};
const FOLDER = path.resolve("app/(app)");
const render = async (name: string) => {
  const { default: page } = (await import(path.join(FOLDER, name, "page.tsx"))) as { default: Page };
  return contents(page({ searchParams: Promise.resolve({ month: MONTH }) }));
};

const TODAY = () => request.today;
/** One entry for every action, by its name. `ids` are the records it is aimed at. */
const ACTIONS: Record<keyof typeof actions, (ids: Ids) => Promise<unknown>> = {
  addTask: () => actions.addTask("new", "today", true),
  toggleTask: (ids) => actions.toggleTask(ids.task, false),
  renameTask: (ids) => actions.renameTask(ids.task, "changed"),
  moveTask: (ids) => actions.toggleTask(ids.task, false).then(() => actions.moveTask(ids.task, "2027-05-05")),
  deleteTask: (ids) => actions.deleteTask(ids.task),
  restoreTask: (ids) => actions.restoreTask(ids.gone),
  toggleHabit: (ids) => actions.toggleHabit(ids.habit, false, TODAY()),
  saveHabit: (ids) => actions.saveHabit(ids.habit, "changed"),
  deleteHabit: (ids) => actions.deleteHabit(ids.habit),
  setGoalDone: (ids) => actions.setGoalDone(ids.goal, true),
  addSubtask: (ids) => actions.addSubtask(ids.goal, "new"),
  toggleSubtask: (ids) => actions.toggleSubtask(ids.subtask, true),
  renameSubtask: (ids) => actions.renameSubtask(ids.subtask, "changed"),
  deleteSubtask: (ids) => actions.deleteSubtask(ids.subtask),
  addOption: () => actions.addOption("goal_area", "New"),
  renameOption: (ids) => actions.renameOption(ids.option, "changed"),
  deleteOption: (ids) => actions.deleteOption(ids.option),
  completeWelcome: () =>
    actions.completeWelcome({ name: "welcomed", year: 2030, word: "welcomed", currency: "EUR", timeZone: null, habits: ["10 min reading"], categories: ["Travel"] }),
  setName: () => actions.setName("changed"),
  setWord: () => actions.setWord("changed"),
  setTheme: () => actions.setTheme("dark"),
  setCurrency: () => actions.setCurrency("CHF"),
  setTimeZone: () => actions.setTimeZone("Pacific/Auckland"),
  setShowCompleted: () => actions.setShowCompleted(false),
  setYear: () => actions.setYear(2031),
  saveRecord: (ids) => actions.saveRecord("events", ids.records.events, form({ title: "changed", date: DAY })),
  deleteRecord: (ids) => actions.deleteRecord("events", ids.records.events),
};
/** These work on the caller's own data whatever ids exist, so they do change something for Bob. */
const NOT_AIMED = ["completeWelcome", "addTask", "addOption", "setName", "setWord", "setTheme", "setCurrency", "setTimeZone", "setShowCompleted", "setYear"];

describe.each([
  ["row-level security and the app's filters", () => app],
  ["the app's filters alone", () => admin],
] as const)("with %s", (_, connection) => {
  describe("pages", () => {
    beforeAll(async () => {
      await prepare();
      await welcomed();
    });
    it.each(Object.keys(PAGES))("/%s shows each person only their own data", async (page) => {
      plannerUses(connection());
      for (const [who, other] of [["ann", "bob"], ["bob", "ann"]] as const) {
        await as(who);
        const shown = await render(page);
        for (const part of PAGES[page]) expect(shown, page).toContain(`${who}-${part}`);
        expect(shown, page).not.toContain(`${other}-`);
        expect(shown, page).not.toContain(other === "ann" ? ann : bob);
        expect(shown, page).not.toContain(`${who}-gone`); // deleted
      }
    });
    it("counts and totals include nobody else", async () => {
      plannerUses(connection());
      await as("ann");
      const before = { today: await render(""), money: await render("money"), year: await render("year"), reset: await render("reset"), journey: await render("journey") };
      expect(before.money).toContain("7,342");
      await as("bob");
      await actions.addTask("more", "today");
      await actions.toggleTask((await idsOf(bob)).gone, true);
      await actions.saveRecord("transactions", null, form({ kind: "Income", amount: "999", category: "bob-pay", date: DAY }));
      const { goal, habit } = await idsOf(bob);
      await actions.toggleHabit(habit, true, "2027-02-09"); // a longer streak than Ann's
      await actions.saveRecord("goals", null, form({ title: "bob-second" }));
      await actions.setGoalDone((await idsOf(bob)).goal, true);
      await actions.addSubtask(goal, "bob-more");
      await actions.toggleSubtask((await idsOf(bob)).subtask, true);
      await actions.saveRecord("reviews", null, form({ month: "2027-01", wins: "bob-january" }));
      const added = await snapshot(bob);
      expect([added.goals.length, added.goal_subtasks.length, added.reviews.length]).toEqual([2, 2, 2]);
      expect(added.point_events.some((row) => row.includes("2027-02-09"))).toBe(true);
      await as("ann");
      expect({ today: await render(""), money: await render("money"), year: await render("year"), reset: await render("reset"), journey: await render("journey") }).toEqual(before);
    });
  });

  it("a new person starts without anyone's milestones", async () => {
    await prepare();
    await as("bob");
    const { goal } = await idsOf(bob);
    await admin.insert(schema.goalSubtasks).values(Array.from({ length: 10 }, (_, i) => ({ userId: bob, goalId: goal, title: `bob-${i}`, isDone: true })));
    await actions.saveRecord("goals", null, form({ title: "bob-finished" }));
    await actions.setGoalDone((await idsOf(bob)).goal, true);
    plannerUses(connection());
    const reached = async () => (await render("journey")).split("\n").filter((value) => value === "true").length;
    const bobs = await reached();
    await as("cam");
    expect(bobs - (await reached())).toBe(4); // first points, a goal, ten sub-tasks and a review
    expect(await render("journey")).toMatch(/Looking back\nSave a monthly review\nfalse/);
  });

  const names = Object.keys(ACTIONS) as (keyof typeof actions)[];
  describe("actions", () => {
    beforeAll(prepare);
    it.each(names)("%s cannot touch someone else's data", async (name) => {
      plannerUses(connection());
      const [before, bobBefore] = [await snapshot(ann), await snapshot(bob)];
      await as("bob");
      // Refused or ignored, and the answer holds nothing of hers.
      const answer = await ACTIONS[name](annIds).catch((error: Error) => error.message);
      expect(await snapshot(ann)).toEqual(before);
      expect(JSON.stringify(answer ?? "")).not.toContain("ann-");
      if (!NOT_AIMED.includes(name)) expect(await snapshot(bob)).toEqual(bobBefore);
    });
    it.each(NAMES)("%s records of someone else can be neither changed nor deleted", async (name) => {
      plannerUses(connection());
      const before = await snapshot(ann);
      await as("bob");
      const change = { ...RECORDS[name]("eve"), user_id: ann, userId: ann, id: String(annIds.records[name]) };
      await actions.saveRecord(name, annIds.records[name], form(change));
      await actions.deleteRecord(name, annIds.records[name]);
      expect(JSON.stringify(await snapshot(bob))).not.toContain(`eve-${Object.values(RECORDS[name]("")).find((value) => value.startsWith("-"))?.slice(1)}`);
      await actions.saveRecord(name, null, form(change)); // a new one, claiming to be Ann's
      expect(await snapshot(ann)).toEqual(before);
      expect(JSON.stringify(await snapshot(bob))).toContain("eve-");
    });
    it("open, urgent and long-deleted tasks of someone else are not touched and change nothing for others", async () => {
      plannerUses(connection());
      await as("ann");
      await actions.addTask("ann-old", "today");
      const old = await idOf(ann, "ann-old");
      await actions.deleteTask(old);
      await admin.update(schema.tasks).set({ deletedAt: sql`now() - interval '40 days'` }).where(eq(schema.tasks.id, old));
      await actions.addTask("ann-open", "today");
      await actions.addTask("ann-urgent", "today", true);
      const before = await snapshot(ann);
      const [open, urgent] = [await idOf(ann, "ann-open"), await idOf(ann, "ann-urgent")];

      await as("bob");
      const points = (await snapshot(bob)).point_events;
      for (const id of [open, urgent]) {
        await actions.toggleTask(id, true);
        await actions.moveTask(id, "2027-06-06");
      }
      await actions.restoreTask(old);
      expect((await snapshot(bob)).point_events).toEqual(points);
      // Bob's own priority stays one when it is reopened or restored, although Ann has an open one.
      await actions.addTask("bob-urgent", "today", true);
      const own = await idOf(bob, "bob-urgent");
      const isPriority = async () => (await admin.select().from(schema.tasks).where(eq(schema.tasks.id, own)))[0].isPriority;
      await actions.toggleTask(own, true);
      await actions.toggleTask(own, false);
      expect(await isPriority()).toBe(true);
      expect(await actions.deleteTask(own)).toBe(true);
      await actions.restoreTask(own);
      expect(await isPriority()).toBe(true);
      expect(await snapshot(ann)).toEqual(before);
    });
    it("equal list entries of two people have nothing to do with each other", async () => {
      plannerUses(connection());
      const option = async (userId: string, label: string) => (await rows<{ id: number; sort_order: number; is_active: boolean }>(sql`select id, sort_order, is_active from planner_options where user_id = ${userId} and label = ${label}`))[0];
      await as("ann");
      for (const label of ["Same", "Taken", "Hidden"]) expect(await actions.addOption("goal_area", label)).toEqual({});
      await actions.deleteOption((await option(ann, "Hidden")).id);
      const before = await snapshot(ann);
      await as("bob");
      const last = Math.max(...(await rows<{ n: number }>(sql`select sort_order n from planner_options where user_id = ${bob} and group_key = 'goal_area'`)).map((row) => row.n));
      expect(await actions.addOption("goal_area", "Same")).toEqual({});
      expect((await option(bob, "Same")).sort_order).toBe(last + 1);
      expect(await actions.addOption("goal_area", "Hidden")).toEqual({});
      expect(await actions.renameOption((await option(bob, "Same")).id, "Taken")).toEqual({});
      await actions.deleteOption((await option(bob, "Taken")).id);
      expect((await option(bob, "Taken")).is_active).toBe(false);
      expect(await snapshot(ann)).toEqual(before);
    });
    // In this order each call has something to change. Without this, a call that never works would pass the tests above.
    it.each(names)("%s does work for the owner", async (name) => {
      plannerUses(connection());
      const before = await snapshot(ann);
      await as("ann");
      await ACTIONS[name](annIds);
      expect(await snapshot(ann)).not.toEqual(before);
    });
  });
});

it("an ended session can do nothing, although its cookie is still there", async () => {
  await prepare();
  await as("ann");
  await admin.execute(sql`delete from sessions`);
  const before = await snapshot(ann);
  for (const [name, run] of Object.entries(ACTIONS)) expect(await run(annIds).then(() => "done", (error: Error) => error.message), name).toBe("REDIRECT /login");
  for (const page of Object.keys(PAGES)) expect(await render(page).then(() => "shown", (error: Error) => error.message), page).toBe("REDIRECT /login");
  expect(await snapshot(ann)).toEqual(before);
});

it("every page and action is covered here", () => {
  const files = readdirSync(FOLDER, { recursive: true, encoding: "utf8" }).filter((file) => path.basename(file) === "page.tsx");
  const inPeopleTest = ["account", "admin"]; // people.test.ts
  expect(files.map((file) => path.dirname(file).replace(/^\.$/, "")).sort()).toEqual([...Object.keys(PAGES), ...inPeopleTest].sort());
  expect(Object.keys(actions).sort()).toEqual(Object.keys(ACTIONS).sort());
});
