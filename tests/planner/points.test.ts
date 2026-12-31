import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { request, reset, signInAs } from "./setup";
import * as schema from "@/db/planner-schema";

const actions = await import("@/app/actions");
let db: Awaited<ReturnType<typeof reset>>;
beforeEach(async () => {
  db = await reset();
});

const tasks = () => db.select().from(schema.tasks).orderBy(schema.tasks.id);
const points = () => db.select().from(schema.pointEvents);

describe("tasks", () => {
  it("awards points once, however often the request arrives", async () => {
    await actions.addTask("Write", "today");
    await Promise.all([actions.toggleTask(1, true), actions.toggleTask(1, true), actions.toggleTask(1, true)]);
    expect(await points()).toMatchObject([{ source: "task:1", points: 10, date: "2027-03-10" }]);
  });

  it("keeps the first completion date when a stale page repeats the request", async () => {
    await actions.addTask("Write", "today");
    await actions.toggleTask(1, true);
    request.today = "2027-03-11";
    await actions.toggleTask(1, true);
    expect((await tasks())[0].doneDate).toBe("2027-03-10");
  });

  it("takes points back on undo, also on a later day", async () => {
    await actions.addTask("Write", "today", true);
    await actions.toggleTask(1, true);
    expect(await points()).toMatchObject([{ points: 20 }]);
    request.today = "2027-03-11";
    await actions.toggleTask(1, false);
    expect(await points()).toEqual([]);
    expect(await tasks()).toMatchObject([{ done: false, doneDate: null, isPriority: true }]);
  });

  it("does not complete a task whose points cannot be saved", async () => {
    await actions.addTask("Write", "today");
    await db.execute(sql`alter table point_events add constraint fail_for_test check (points < 0)`);
    try {
      await expect(actions.toggleTask(1, true)).rejects.toThrow();
    } finally {
      await db.execute(sql`alter table point_events drop constraint fail_for_test`);
    }
    expect((await tasks())[0].done).toBe(false);
  });

  it("keeps earned points when a finished task is deleted", async () => {
    await actions.addTask("Write", "today");
    await actions.toggleTask(1, true);
    await actions.deleteTask(1);
    expect(await points()).toHaveLength(1);
  });

  it("ignores a task that no longer exists", async () => {
    await actions.toggleTask(99, true);
    expect(await points()).toEqual([]);
  });
});

describe("priority", () => {
  it("replaces an open priority but leaves finished ones alone", async () => {
    await actions.addTask("One", "today", true);
    await actions.toggleTask(1, true);
    await actions.addTask("Two", "today", true);
    await actions.addTask("Three", "today", true);
    expect((await tasks()).map((t) => t.isPriority)).toEqual([true, false, true]);
  });

  it("reopens as a normal task when another priority is open", async () => {
    await actions.addTask("One", "today", true);
    await actions.toggleTask(1, true);
    await actions.addTask("Two", "today", true);
    await actions.toggleTask(1, false);
    expect((await tasks()).map((t) => t.isPriority)).toEqual([false, true]);
    expect(await points()).toEqual([]);
  });
});

describe("habits", () => {
  beforeEach(async () => {
    await actions.saveHabit(null, "Walk");
  });

  it("counts for the day the page showed, even after midnight", async () => {
    request.today = "2027-03-11";
    await actions.toggleHabit(1, true, "2027-03-10");
    expect(await db.select().from(schema.habitLogs)).toMatchObject([{ habitId: 1, date: "2027-03-10" }]);
    expect(await points()).toMatchObject([{ date: "2027-03-10", points: 5 }]);
  });

  it("accepts only today and yesterday", async () => {
    for (const day of ["2027-03-08", "2027-03-11", "nonsense"]) await expect(actions.toggleHabit(1, true, day)).rejects.toThrow();
    request.today = "2028-03-01";
    await signInAs("tester@example.com"); // the old session has expired
    await actions.toggleHabit(1, true, "2028-02-29");
    expect(await points()).toHaveLength(1);
  });

  it("awards and removes points once", async () => {
    await Promise.all([actions.toggleHabit(1, true, request.today), actions.toggleHabit(1, true, request.today)]);
    expect(await points()).toHaveLength(1);
    await actions.toggleHabit(1, false, request.today);
    expect(await points()).toEqual([]);
  });

  it("ignores a habit deleted elsewhere", async () => {
    await actions.deleteHabit(1);
    await actions.toggleHabit(1, true, request.today);
    expect(await points()).toEqual([]);
  });
});

describe("monthly review", () => {
  const review = (wins: string) => {
    const data = new FormData();
    data.set("month", "2027-02");
    data.set("wins", wins);
    return data;
  };

  it("awards points once per month", async () => {
    await actions.saveRecord("reviews", null, review("Ran"));
    await actions.saveRecord("reviews", null, review("Ran more"));
    expect(await points()).toMatchObject([{ source: "review:2027-02", points: 50 }]);
  });

  it("does not save the review when its points fail", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await db.execute(sql`alter table point_events add constraint fail_for_test check (points < 0)`);
    try {
      expect((await actions.saveRecord("reviews", null, review("Ran"))).error).toContain("Could not save");
    } finally {
      await db.execute(sql`alter table point_events drop constraint fail_for_test`);
      log.mockRestore();
    }
    expect(await db.select().from(schema.reviews)).toEqual([]);
  });
});
