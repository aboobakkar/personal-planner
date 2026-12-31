import { asc, desc, eq } from "drizzle-orm";
import { PageHeader } from "@/components/page-header";
import { Records } from "@/components/records";
import { getOptions } from "@/db/options";
import { asUser } from "@/db/planner";
import { goals, goalSubtasks } from "@/db/planner-schema";
import { goalProgress } from "@/lib/goals";

export const metadata = { title: "Goals · Life Planner" };

export default async function GoalsPage() {
  const [year, rows, subtasks, options] = await asUser((scope) => {
    const { tx, mine, profile } = scope;
    return Promise.all([
      profile.year,
      tx.select().from(goals).where(mine(goals, eq(goals.year, profile.year))).orderBy(asc(goals.targetDate), desc(goals.id)),
      tx
        .select({ id: goalSubtasks.id, goalId: goalSubtasks.goalId, title: goalSubtasks.title, isDone: goalSubtasks.isDone })
        .from(goalSubtasks)
        .where(mine(goalSubtasks))
        .orderBy(asc(goalSubtasks.sortOrder), asc(goalSubtasks.id)),
      getOptions(scope),
    ]);
  });
  const done = rows.filter((g) => goalProgress(subtasks.filter((s) => s.goalId === g.id), g.progress === 100).complete).length;
  return (
    <>
      <PageHeader title="Goals" subtitle={`${done} of ${rows.length} completed in ${year}`} />
      <Records resource="goals" rows={rows} subtasks={subtasks} options={options} empty="What would make this year great?" />
    </>
  );
}
