import { eq } from "drizzle-orm";
import { beforeEach, expect, it } from "vitest";
import { request, reset } from "./setup";
import * as schema from "@/db/planner-schema";

const actions = await import("@/app/actions");
let db: Awaited<ReturnType<typeof reset>>;
beforeEach(async () => {
  db = await reset();
});
const tasks = () => db.select().from(schema.tasks).orderBy(schema.tasks.id);

it("moves an open task to today or later", async () => {
  await actions.addTask("Write", "today");
  await actions.moveTask(1, "2027-04-01");
  expect((await tasks())[0].dueDate).toBe("2027-04-01");
  await expect(actions.moveTask(1, "2027-03-09")).rejects.toThrow();
  await expect(actions.moveTask(1, "2027-02-30")).rejects.toThrow();
});

it("does not move a finished task", async () => {
  await actions.addTask("Write", "today");
  await actions.toggleTask(1, true);
  await actions.moveTask(1, "2027-04-01");
  expect((await tasks())[0].dueDate).toBe("2027-03-10");
});

it("restores a finished task with its points still reversible", async () => {
  await actions.addTask("Write", "today", true);
  await actions.toggleTask(1, true);
  expect(await actions.deleteTask(1)).toBe(true);
  expect(await actions.deleteTask(1)).toBe(false);
  request.today = "2027-03-11";
  await actions.restoreTask(1);
  await actions.restoreTask(1);
  expect(await tasks()).toMatchObject([{ id: 1, title: "Write", isPriority: true, done: true, doneDate: "2027-03-10" }]);
  await actions.toggleTask(1, false);
  expect(await db.select().from(schema.pointEvents)).toEqual([]);
});

it("restores an old priority as a normal task when another is open", async () => {
  await actions.addTask("One", "today", true);
  await actions.deleteTask(1);
  await actions.addTask("Two", "today", true);
  await actions.restoreTask(1);
  expect((await tasks()).map((t) => t.isPriority)).toEqual([false, true]);
});

it("treats a deleted task as gone, and removes it for good after 30 days", async () => {
  await actions.addTask("One", "today", true);
  await actions.addTask("Two", "today");
  await actions.deleteTask(1);
  await actions.toggleTask(1, true);
  await actions.renameTask(1, "Changed");
  await actions.moveTask(1, "2027-04-01");
  expect((await tasks())[0]).toMatchObject({ title: "One", done: false, dueDate: "2027-03-10" });
  expect(await db.select().from(schema.pointEvents)).toEqual([]);
  await db.update(schema.tasks).set({ deletedAt: new Date(Date.now() - 31 * 86_400_000) }).where(eq(schema.tasks.id, 1));
  await actions.deleteTask(2);
  expect((await tasks()).map((t) => t.id)).toEqual([2]);
  await actions.restoreTask(1); // nothing to bring back
  await actions.restoreTask(50);
  expect((await tasks()).map((t) => t.id)).toEqual([2]);
});
