import { inspect } from "node:util";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/planner-schema";
import type { Database } from "@/db/connect";
import { formatMoney } from "@/lib/money";
import { request, reset, signInAs } from "./setup";

const { getProfile } = await import("@/db/planner");
const actions = await import("@/app/actions");
let db: Database;
beforeEach(async () => {
  db = await reset();
});
const at = (time: string) => vi.setSystemTime(time);
const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [k, v] of Object.entries(values)) data.set(k, v);
  return data;
};

it("a new account follows its device and starts in the current year", async () => {
  expect(await getProfile()).toMatchObject({ word: "Optimistic", year: 2027, theme: "auto", currency: "INR", timeZone: null, showCompleted: true, today: "2027-03-10" });
  at("2027-12-31T20:00:00Z");
  await signInAs("later@example.com");
  request.cookies.set("tz", "Asia%2FKolkata"); // where it is already 2028
  expect(await getProfile()).toMatchObject({ year: 2028, zone: "Asia/Kolkata", today: "2028-01-01" });
});

it("each person keeps their own settings", async () => {
  await actions.setName("Ann");
  await actions.setTheme("dark");
  await actions.setCurrency("CHF");
  await actions.setTimeZone("Pacific/Auckland");
  await actions.setShowCompleted(false);
  await actions.setYear(2030);
  await actions.setWord("Brave");
  const anns = { name: "Ann", word: "Brave", year: 2030, theme: "dark", currency: "CHF", timeZone: "Pacific/Auckland", showCompleted: false };
  expect(await getProfile()).toMatchObject(anns);
  await signInAs("other@example.com");
  expect(await getProfile()).toMatchObject({ word: "Optimistic", year: 2027, theme: "auto", currency: "INR", timeZone: null, showCompleted: true });
  await signInAs("tester@example.com"); // on any device
  expect(await getProfile()).toMatchObject(anns);
});

describe("the chosen time zone", () => {
  it("decides the day for tasks, points and habits, whatever the device says", async () => {
    at("2027-03-10T20:00:00Z");
    request.cookies.set("tz", "America%2FNew_York");
    await actions.saveHabit(null, "Walk");
    await actions.setTimeZone("Asia/Kolkata"); // 11 March, half past one
    await actions.addTask("Write", "today");
    await actions.toggleTask(1, true);
    expect(await db.select().from(schema.tasks)).toMatchObject([{ dueDate: "2027-03-11", doneDate: "2027-03-11" }]);
    expect(await db.select().from(schema.pointEvents)).toMatchObject([{ date: "2027-03-11" }]);
    await actions.toggleHabit(1, true, "2027-03-11");
    await expect(actions.toggleHabit(1, true, "2027-03-09")).rejects.toThrow("today or yesterday");
    await actions.setTimeZone(null);
    expect(await getProfile()).toMatchObject({ zone: "America/New_York", today: "2027-03-10" });
    await expect(actions.toggleHabit(1, true, "2027-03-11")).rejects.toThrow("today or yesterday");
  });
  it.each(["%", "%E0%A4%A", "Nowhere/Land", "x".repeat(500), ""])("a broken device cookie %j is ignored", async (value) => {
    request.cookies.set("tz", value);
    expect(await getProfile()).toMatchObject({ zone: "UTC", today: "2027-03-10" });
  });
});

it("years keep their own word and goals", async () => {
  await actions.setWord("First");
  await actions.saveRecord("goals", null, form({ title: "Old goal" }));
  const { default: GoalsPage } = await import("@/app/(app)/goals/page");
  const shown = async () => inspect(await GoalsPage(), { depth: 12 });
  expect(await shown()).toContain("Old goal");
  await actions.setYear(2028);
  expect(await shown()).not.toContain("Old goal");
  expect(await getProfile()).toMatchObject({ year: 2028, word: "Optimistic" });
  await actions.setWord("Second");
  await actions.saveRecord("goals", null, form({ title: "New goal" }));
  await Promise.all([actions.setYear(2027), actions.setYear(2027)]);
  expect(await getProfile()).toMatchObject({ year: 2027, word: "First" });
  expect((await db.select().from(schema.goals)).map(({ title, year }) => [title, year]).sort()).toEqual([["New goal", 2028], ["Old goal", 2027]]);
});

it("refuses values that no menu offers", async () => {
  const before = await getProfile();
  const wrong = [
    () => actions.setTheme("pink" as "dark"),
    ...["XYZ", "inr", "constructor", 5, null].map((v) => () => actions.setCurrency(v as string)),
    ...["Nowhere/Land", "", 5, {}].map((v) => () => actions.setTimeZone(v as string)),
    ...[1999, 2101, 2027.5, "2027", null].map((v) => () => actions.setYear(v as number)),
  ];
  for (const run of wrong) await expect(run()).rejects.toThrow("Unknown");
  expect(await getProfile()).toEqual(before);
});

it("shows amounts in the person's currency", () => {
  expect([formatMoney(12345678, "INR"), formatMoney(12345678, "USD"), formatMoney(150000, "JPY")]).toEqual(["₹1,23,456.78", "$123,456.78", "¥1,500"]);
});
