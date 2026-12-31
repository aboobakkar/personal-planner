import { beforeEach, expect, it } from "vitest";
import { reset } from "./setup";
import * as schema from "@/db/planner-schema";

const actions = await import("@/app/actions");
let db: Awaited<ReturnType<typeof reset>>;
beforeEach(async () => {
  db = await reset();
});

// The in-memory database runs these one after another; on a server they truly overlap.
it("stays consistent when toggles and new priorities overlap", async () => {
  for (let round = 0; round < 10; round++) {
    await actions.addTask(`Priority ${round}`, "today", true);
    const [latest] = (await db.select().from(schema.tasks)).slice(-1);
    await Promise.all([
      actions.toggleTask(latest.id, true),
      actions.toggleTask(latest.id, false),
      actions.toggleTask(latest.id, true),
      actions.addTask(`Rival ${round}a`, "today", true),
      actions.addTask(`Rival ${round}b`, "today", true),
      actions.toggleTask(latest.id, false),
    ]);
    const tasks = await db.select().from(schema.tasks);
    const sources = (await db.select().from(schema.pointEvents)).map((p) => p.source).sort();
    expect(sources).toEqual(tasks.filter((t) => t.done).map((t) => `task:${t.id}`).sort());
    expect(tasks.filter((t) => t.isPriority && !t.done).length).toBeLessThanOrEqual(1);
  }
});
