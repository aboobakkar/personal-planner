import { asc, eq, isNull, or, sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import { TodayBoard } from "@/components/today-board";
import { asUser } from "@/db/planner";
import { events, habitLogs, habits, pointEvents, tasks } from "@/db/planner-schema";
import { addMonths, hourIn, monthName } from "@/lib/dates";

export default async function TodayPage() {
  const { profile, taskRows, habitRows, logs, total, dates, eventRows } = await asUser(async ({ tx, mine, profile }) => {
    const { today } = profile;
    const [taskRows, habitRows, logs, [total], dates, eventRows] = await Promise.all([
      // Everything open, whenever it is due, and anything finished today.
      tx
        .select({ id: tasks.id, title: tasks.title, dueDate: tasks.dueDate, isPriority: tasks.isPriority, done: tasks.done })
        .from(tasks)
        .where(mine(tasks, isNull(tasks.deletedAt), or(eq(tasks.done, false), eq(tasks.doneDate, today))))
        .orderBy(asc(tasks.dueDate), asc(tasks.id)),
      tx.select({ id: habits.id, name: habits.name }).from(habits).where(mine(habits)).orderBy(asc(habits.id)),
      tx.select({ habitId: habitLogs.habitId }).from(habitLogs).where(mine(habitLogs, eq(habitLogs.date, today))),
      tx.select({ points: sql<number>`coalesce(sum(${pointEvents.points}), 0)::int` }).from(pointEvents).where(mine(pointEvents)),
      tx.selectDistinct({ date: pointEvents.date }).from(pointEvents).where(mine(pointEvents)),
      tx.select({ id: events.id, title: events.title, time: events.time }).from(events).where(mine(events, eq(events.date, today))).orderBy(asc(events.time), asc(events.id)),
    ]);
    return { profile, taskRows, habitRows, logs, total, dates, eventRows };
  });

  if (!profile.onboarded) redirect("/welcome");
  const { today } = profile;
  const hour = hourIn(profile.zone);
  const greeting = hour >= 5 && hour < 12 ? "Good morning" : hour >= 12 && hour < 17 ? "Good afternoon" : "Good evening";
  const doneIds = new Set(logs.map((l) => l.habitId));
  // In the first week of a month the reset is still about the month that just ended.
  const month = Number(today.slice(8)) <= 7 ? addMonths(today.slice(0, 7), -1) : today.slice(0, 7);

  return (
    <TodayBoard
      today={today}
      greeting={greeting}
      name={profile.name}
      year={profile.year}
      word={profile.word}
      showCompleted={profile.showCompleted}
      tasks={taskRows}
      habits={habitRows.map((h) => ({ id: h.id, name: h.name, done: doneIds.has(h.id) }))}
      points={total.points}
      activeDates={dates.map((d) => d.date)}
      events={eventRows}
      resetMonth={monthName(month, { month: "long" })}
    />
  );
}
