import { asc, desc } from "drizzle-orm";
import { PageHeader } from "@/components/page-header";
import { Records } from "@/components/records";
import { getDb } from "@/db";
import { getOptions } from "@/db/options";
import { goals, goalSubtasks } from "@/db/schema";
import { goalProgress } from "@/lib/goals";

export const metadata = { title: "Goals · 2027 Life Planner" };

export default async function GoalsPage() {
  const db = await getDb();
  const [rows, subtasks] = await Promise.all([
    db.select().from(goals).orderBy(asc(goals.targetDate), desc(goals.id)),
    db
      .select({ id: goalSubtasks.id, goalId: goalSubtasks.goalId, title: goalSubtasks.title, isDone: goalSubtasks.isDone })
      .from(goalSubtasks)
      .orderBy(asc(goalSubtasks.sortOrder), asc(goalSubtasks.id)),
  ]);
  const done = rows.filter((g) => goalProgress(subtasks.filter((s) => s.goalId === g.id), g.progress === 100).complete).length;
  return (
    <>
      <PageHeader title="Goals" subtitle={`${done} of ${rows.length} completed`} />
      <Records resource="goals" rows={rows} subtasks={subtasks} options={await getOptions()} empty="What would make this year great?" />
    </>
  );
}
