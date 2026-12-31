import { beforeEach, expect, it } from "vitest";
import { request, reset } from "./setup";
import * as schema from "@/db/schema";

const actions = await import("@/app/actions");
let db: Awaited<ReturnType<typeof reset>>;
beforeEach(async () => {
  db = await reset();
});

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [k, v] of Object.entries(values)) data.set(k, v);
  return data;
};

it("turns away signed-out callers", async () => {
  request.cookies.clear();
  await expect(actions.addTask("x", "today")).rejects.toThrow("REDIRECT /login");
  await expect(actions.deleteTask(1)).rejects.toThrow("REDIRECT /login");
  expect(await db.select().from(schema.tasks)).toHaveLength(0);
});

it("saves and removes a record", async () => {
  expect(await actions.saveRecord("transactions", null, form({ kind: "Expense", amount: "12.50", category: "Food", date: "2027-03-10" }))).toEqual({});
  const [row] = await db.select().from(schema.transactions);
  expect(row.amount).toBe(1250);
  await actions.deleteRecord("transactions", row.id);
  expect(await db.select().from(schema.transactions)).toHaveLength(0);
});

it("reports invalid fields without saving", async () => {
  const result = await actions.saveRecord("events", null, form({ title: "", date: "2027-02-30" }));
  expect(result.error).toContain("required");
  expect(await db.select().from(schema.events)).toHaveLength(0);
});

it("gives sub-task points once and takes them back", async () => {
  const [goal] = await db.insert(schema.goals).values({ title: "Run" }).returning();
  await actions.addSubtask(goal.id, "Shoes");
  await actions.toggleSubtask(1, true);
  await actions.toggleSubtask(1, true);
  expect(await db.select().from(schema.pointEvents)).toMatchObject([{ source: "subtask:1", points: 5 }]);
  await actions.toggleSubtask(1, false);
  expect(await db.select().from(schema.pointEvents)).toHaveLength(0);
});
