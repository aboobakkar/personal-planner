import { asc, desc } from "drizzle-orm";
import { PageHeader } from "@/components/page-header";
import { Records } from "@/components/records";
import { getDb } from "@/db";
import { goals } from "@/db/schema";

export const metadata = { title: "Goals · 2027 Life Planner" };

export default async function GoalsPage() {
  const db = await getDb();
  const rows = await db.select().from(goals).orderBy(asc(goals.targetDate), desc(goals.id));
  const done = rows.filter((g) => g.progress === 100).length;
  return (
    <>
      <PageHeader title="Goals" subtitle={`${done} of ${rows.length} completed`} />
      <Records resource="goals" rows={rows} empty="What would make this year great?" />
    </>
  );
}
