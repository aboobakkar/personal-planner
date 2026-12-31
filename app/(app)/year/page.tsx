import { asc, gte, like, lte, sql } from "drizzle-orm";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { Records } from "@/components/records";
import { asUser } from "@/db/planner";
import { monthPlans, pointEvents, reviews } from "@/db/planner-schema";
import { PLANNER_YEAR } from "@/lib/config";
import { addMonths, monthName } from "@/lib/dates";

export const metadata = { title: "Year · 2027 Life Planner" };

export default async function YearPage() {
  const prefix = `${PLANNER_YEAR}-%`;
  const [plans, activity, reviewed] = await asUser(({ tx, mine }) =>
    Promise.all([
      tx.select().from(monthPlans).where(mine(monthPlans, like(monthPlans.month, prefix))).orderBy(asc(monthPlans.month)),
      tx
        .select({ month: sql<string>`to_char(${pointEvents.date}, 'YYYY-MM')`, points: sql<number>`sum(${pointEvents.points})::int`, days: sql<number>`count(distinct ${pointEvents.date})::int` })
        .from(pointEvents)
        .where(mine(pointEvents, gte(pointEvents.date, `${PLANNER_YEAR}-01-01`), lte(pointEvents.date, `${PLANNER_YEAR}-12-31`)))
        .groupBy(sql`1`),
      tx.select({ month: reviews.month }).from(reviews).where(mine(reviews, like(reviews.month, prefix))),
    ]),
  );
  const months = Array.from({ length: 12 }, (_, i) => addMonths(`${PLANNER_YEAR}-01`, i));
  const points = activity.reduce((n, a) => n + a.points, 0);
  const days = activity.reduce((n, a) => n + a.days, 0);

  return (
    <>
      <PageHeader title={`${PLANNER_YEAR}`} subtitle={`${days} active days · ${points} points`} />
      <ol className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
        {months.map((m) => {
          const plan = plans.find((p) => p.month === m);
          const stats = activity.find((a) => a.month === m);
          return (
            <li key={m} className="card">
              <h2 className="font-semibold">{monthName(m, { month: "long" })}</h2>
              <p className="text-sm wrap-anywhere font-serif italic text-moss dark:text-moss-300">{plan?.theme ?? "No theme yet"}</p>
              <p className="muted mt-2">
                {stats?.days ?? 0} days · {stats?.points ?? 0} pts
              </p>
              <Link href={`/reset?month=${m}`} className="muted underline">
                {reviewed.some((r) => r.month === m) ? "Reviewed ✓" : "Review"}
              </Link>
            </li>
          );
        })}
      </ol>
      <h2 className="section-title">Month themes</h2>
      <Records resource="monthPlans" rows={plans} defaults={{ month: `${PLANNER_YEAR}-01` }} empty={`Give each month of ${PLANNER_YEAR} a theme.`} />
    </>
  );
}
