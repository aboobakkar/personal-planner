import { asc, eq, gte, or, sql } from "drizzle-orm";
import { TodayBoard } from "@/components/today-board";
import { getDb } from "@/db";
import { events, habitLogs, habits, pointEvents, settings, tasks } from "@/db/schema";
import { defaultName, getTimeZone, PLANNER_YEAR } from "@/lib/config";
import { addDays, addMonths, hourIn, monthName, todayIn } from "@/lib/dates";

export default async function TodayPage() {
  const db = await getDb();
  const zone = await getTimeZone();
  const today = todayIn(zone);
  const hour = hourIn(zone);
  const greeting = hour >= 5 && hour < 12 ? "Good morning" : hour >= 12 && hour < 17 ? "Good afternoon" : "Good evening";

  const [wordRow, nameRow, taskRows, habitRows, logs, [total], dates, eventRows] = await Promise.all([
    db.select().from(settings).where(eq(settings.key, "word")),
    db.select().from(settings).where(eq(settings.key, "name")),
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
    db.select({ id: events.id, title: events.title, time: events.time }).from(events).where(eq(events.date, today)).orderBy(asc(events.time), asc(events.id)),
  ]);

  const doneIds = new Set(logs.map((l) => l.habitId));
  // In the first week of a month the reset is still about the month that just ended.
  const month = Number(today.slice(8)) <= 7 ? addMonths(today.slice(0, 7), -1) : today.slice(0, 7);

  return (
    <TodayBoard
      today={today}
      greeting={greeting}
      name={nameRow[0]?.value ?? defaultName()}
      year={PLANNER_YEAR}
      word={wordRow[0]?.value ?? "Optimistic"}
      tasks={taskRows.filter((t) => t.dueDate <= addDays(today, 1))}
      habits={habitRows.map((h) => ({ id: h.id, name: h.name, done: doneIds.has(h.id) }))}
      points={total.points}
      activeDates={dates.map((d) => d.date)}
      events={eventRows}
      resetMonth={monthName(month, { month: "long" })}
    />
  );
}
