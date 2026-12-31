import { asc, desc, gte, sql } from "drizzle-orm";
import { PageHeader } from "@/components/page-header";
import { Records } from "@/components/records";
import { getDb } from "@/db";
import { habitLogs, habits, healthLogs } from "@/db/schema";
import { getToday } from "@/lib/config";
import { addDays, formatDate } from "@/lib/dates";

export const metadata = { title: "Health · 2027 Life Planner" };

export default async function HealthPage() {
  const db = await getDb();
  const today = await getToday();
  const week = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const [rows, habitRows, logs] = await Promise.all([
    db.select().from(healthLogs).orderBy(desc(healthLogs.date)).limit(120),
    db.select().from(habits).orderBy(asc(habits.id)),
    db.select().from(habitLogs).where(gte(habitLogs.date, sql`${week[0]}`)),
  ]);
  const done = new Set(logs.map((l) => `${l.habitId}:${l.date}`));

  return (
    <>
      <PageHeader title="Health" subtitle="Sleep, movement and daily habits" />
      <section className="card mb-3">
        <h2 className="card-title mb-2">Last 7 days of habits</h2>
        <table className="w-full table-fixed text-sm">
          <thead>
            <tr className="muted">
              <th className="w-2/5 text-left font-medium">Habit</th>
              {week.map((d) => (
                <th key={d} className="font-medium">
                  {formatDate(d, { weekday: "narrow" })}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {habitRows.map((h) => (
              <tr key={h.id}>
                <th className="truncate py-1.5 text-left font-normal">{h.name}</th>
                {week.map((d) => {
                  const ok = done.has(`${h.id}:${d}`);
                  return (
                    <td key={d} className="text-center">
                      <span
                        className={`inline-block size-4 rounded-full ${ok ? "bg-moss-600 dark:bg-moss-300" : "bg-moss/15 dark:bg-white/15"}`}
                        role="img"
                        aria-label={`${formatDate(d)}: ${ok ? "done" : "not done"}`}
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <Records resource="healthLogs" rows={rows} defaults={{ date: today }} empty="Log your first day." />
    </>
  );
}
