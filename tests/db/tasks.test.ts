import { beforeEach, expect, it } from "vitest";
import { request, reset } from "./setup";
import * as schema from "@/db/schema";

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
  const deleted = await actions.deleteTask(1);
  request.today = "2027-03-11";
  await actions.restoreTask(deleted!);
  await actions.restoreTask(deleted!);
  expect(await tasks()).toMatchObject([{ id: 1, title: "Write", isPriority: true, done: true, doneDate: "2027-03-10" }]);
  await actions.toggleTask(1, false);
  expect(await db.select().from(schema.pointEvents)).toEqual([]);
});

it("restores an old priority as a normal task when another is open", async () => {
  await actions.addTask("One", "today", true);
  const deleted = await actions.deleteTask(1);
  await actions.addTask("Two", "today", true);
  await actions.restoreTask(deleted!);
  expect((await tasks()).map((t) => t.isPriority)).toEqual([false, true]);
});

it("refuses to restore an id that was never used", async () => {
  await actions.addTask("One", "today");
  const deleted = await actions.deleteTask(1);
  await expect(actions.restoreTask({ ...deleted!, id: 50 })).rejects.toThrow();
  await actions.addTask("Two", "today");
  expect((await tasks()).map((t) => t.id)).toEqual([2]);
});
