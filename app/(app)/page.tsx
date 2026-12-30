import { asc, eq, gte, or, sql } from "drizzle-orm";
import { Banner } from "@/components/banner";
import { TodayBoard } from "@/components/today-board";
import { getDb } from "@/db";
import { habitLogs, habits, pointEvents, settings, tasks } from "@/db/schema";
import { getTimeZone, NAME, PLANNER_YEAR } from "@/lib/config";
import { addDays, addMonths, formatDate, hourIn, monthName, todayIn } from "@/lib/dates";

export default async function TodayPage() {
  const db = await getDb();
  const zone = await getTimeZone();
  const today = todayIn(zone);
  const hour = hourIn(zone);
  const greeting = hour >= 5 && hour < 12 ? "Good morning" : hour >= 12 && hour < 17 ? "Good afternoon" : "Good evening";

  const [wordRow, taskRows, habitRows, logs, [total], dates] = await Promise.all([
    db.select().from(settings).where(eq(settings.key, "word")),
    // Open tasks (including overdue ones), anything finished today, and tomorrow's.
    db
      .select()
      .from(tasks)
      .where(or(eq(tasks.done, false), eq(tasks.doneDate, today), gte(tasks.dueDate, addDays(today, 1))))
      .orderBy(asc(tasks.dueDate), asc(tasks.id)),
    db.select().from(habits).orderBy(asc(habits.id)),
    db.select().from(habitLogs).where(eq(habitLogs.date, today)),
    db.select({ points: sql<number>`coalesce(sum(${pointEvents.points}), 0)::int` }).from(pointEvents),
    db.selectDistinct({ date: pointEvents.date }).from(pointEvents),
  ]);

  const doneIds = new Set(logs.map((l) => l.habitId));
  // In the first week of a month the reset is still about the month that just ended.
  const month = Number(today.slice(8)) <= 7 ? addMonths(today.slice(0, 7), -1) : today.slice(0, 7);

  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-3xl shadow-sm">
        <Banner />
      </div>
      <header>
        <h1 className="text-2xl font-bold tracking-tight wrap-anywhere">
          {greeting}, {NAME}
        </h1>
        <p className="muted">{formatDate(today, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</p>
      </header>
      <TodayBoard
        today={today}
        year={PLANNER_YEAR}
        word={wordRow[0]?.value ?? "Optimistic"}
        tasks={taskRows.filter((t) => t.dueDate <= addDays(today, 1))}
        habits={habitRows.map((h) => ({ id: h.id, name: h.name, done: doneIds.has(h.id) }))}
        points={total.points}
        activeDates={dates.map((d) => d.date)}
        resetMonth={monthName(month, { month: "long" })}
      />
    </div>
  );
}
