import { desc, eq, gte, isNull, lt, sql } from "drizzle-orm";
import { MonthSwitcher } from "@/components/month-switcher";
import { PageHeader } from "@/components/page-header";
import { RecordForm } from "@/components/record-form";
import { Records } from "@/components/records";
import { asUser } from "@/db/planner";
import { pointEvents, reviews, tasks } from "@/db/planner-schema";
import { getToday } from "@/lib/config";
import { addMonths, isMonth, monthName } from "@/lib/dates";

export const metadata = { title: "Reset · 2027 Life Planner" };

export default async function ResetPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const params = await searchParams;
  const today = await getToday();
  const fallback = Number(today.slice(8)) <= 7 ? addMonths(today.slice(0, 7), -1) : today.slice(0, 7);
  const month = isMonth(params.month) ? params.month : fallback;
  const [from, to] = [`${month}-01`, `${addMonths(month, 1)}-01`];

  const [all, [doneTasks], [earned]] = await asUser(({ tx, mine }) =>
    Promise.all([
      tx.select().from(reviews).where(mine(reviews)).orderBy(desc(reviews.month)),
      tx
        .select({ n: sql<number>`count(*)::int` })
        .from(tasks)
        .where(mine(tasks, isNull(tasks.deletedAt), eq(tasks.done, true), gte(tasks.doneDate, from), lt(tasks.doneDate, to))),
      tx
        .select({ n: sql<number>`coalesce(sum(${pointEvents.points}), 0)::int` })
        .from(pointEvents)
        .where(mine(pointEvents, gte(pointEvents.date, from), lt(pointEvents.date, to))),
    ]),
  );
  const current = all.find((r) => r.month === month);
  const others = all.filter((r) => r.month !== month);

  return (
    <>
      <PageHeader title="Monthly reset" subtitle="Look back, then begin again" />
      <MonthSwitcher month={month} path="/reset" />
      <p className="card muted mb-3">
        In {monthName(month)} you finished <strong>{doneTasks.n}</strong> tasks and earned <strong>{earned.n}</strong> points.
      </p>
      <section className="card mb-6">
        <RecordForm key={current?.id ?? month} resource="reviews" row={current} defaults={{ month }} submitLabel="Save review" />
      </section>
      {others.length > 0 && (
        <>
          <h2 className="section-title">Past reviews</h2>
          <Records resource="reviews" rows={others} defaults={{ month }} empty="" />
        </>
      )}
    </>
  );
}
