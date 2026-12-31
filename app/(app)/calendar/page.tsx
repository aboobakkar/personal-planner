import { asc, gte, isNull, lt } from "drizzle-orm";
import Link from "next/link";
import { MonthSwitcher } from "@/components/month-switcher";
import { PageHeader } from "@/components/page-header";
import { Records } from "@/components/records";
import { asUser } from "@/db/planner";
import { events, tasks } from "@/db/planner-schema";
import { addDays, addMonths, formatDate, isDate, isMonth } from "@/lib/dates";

export const metadata = { title: "Calendar · Life Planner" };

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ month?: string; day?: string }> }) {
  const params = await searchParams;
  const { today, month, from, to, monthEvents, monthTasks } = await asUser(async ({ tx, mine, profile: { today } }) => {
    const month = isDate(params.day) ? params.day.slice(0, 7) : isMonth(params.month) ? params.month : today.slice(0, 7);
    const [from, to] = [`${month}-01`, `${addMonths(month, 1)}-01`];
    const [monthEvents, monthTasks] = await Promise.all([
      tx.select().from(events).where(mine(events, gte(events.date, from), lt(events.date, to))).orderBy(asc(events.date), asc(events.time)),
      tx.select().from(tasks).where(mine(tasks, isNull(tasks.deletedAt), gte(tasks.dueDate, from), lt(tasks.dueDate, to))).orderBy(asc(tasks.id)),
    ]);
    return { today, month, from, to, monthEvents, monthTasks };
  });
  const selected = isDate(params.day) ? params.day : today.startsWith(month) ? today : `${month}-01`;

  const days: string[] = [];
  for (let d = from; d < to; d = addDays(d, 1)) days.push(d);
  const offset = (new Date(`${from}T00:00:00Z`).getUTCDay() + 6) % 7; // Monday first
  const dayTasks = monthTasks.filter((t) => t.dueDate === selected);

  return (
    <>
      <PageHeader title="Calendar" subtitle="Events and to-dos by day" />
      <MonthSwitcher month={month} path="/calendar" />
      <div className="card mb-3 p-2 sm:p-4">
        <div className="grid grid-cols-7 gap-1 text-center text-sm">
          {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
            <span key={i} className="muted py-1">
              {d}
            </span>
          ))}
          {Array.from({ length: offset }, (_, i) => (
            <span key={i} />
          ))}
          {days.map((d) => {
            const hasEvent = monthEvents.some((e) => e.date === d);
            const hasTask = monthTasks.some((t) => t.dueDate === d);
            const isSelected = d === selected;
            return (
              <Link
                key={d}
                href={`/calendar?day=${d}`}
                scroll={false}
                aria-current={isSelected ? "date" : undefined}
                aria-label={`${formatDate(d)}${hasEvent ? ", has events" : ""}${hasTask ? ", has tasks" : ""}`}
                className={`flex h-12 min-w-0 flex-col items-center justify-center rounded-xl sm:h-16 ${
                  isSelected ? "bg-moss text-white dark:bg-moss-600" : d === today ? "bg-moss/15 dark:bg-moss-300/20" : "hover:bg-moss/10 dark:hover:bg-white/10"
                }`}
              >
                {Number(d.slice(8))}
                <span className="flex h-1.5 gap-0.5">
                  {hasEvent && <span className="size-1.5 rounded-full bg-pink-400" />}
                  {hasTask && <span className="size-1.5 rounded-full bg-emerald-400" />}
                </span>
              </Link>
            );
          })}
        </div>
      </div>

      <h2 className="section-title">{formatDate(selected, { weekday: "long", day: "numeric", month: "long" })}</h2>
      {dayTasks.length > 0 && (
        <ul className="card mb-3 space-y-1">
          {dayTasks.map((t) => (
            <li key={t.id} className={`wrap-anywhere ${t.done ? "text-slate-600 line-through dark:text-slate-300" : ""}`}>
              {t.done ? "✓" : "○"} {t.title}
            </li>
          ))}
        </ul>
      )}
      <Records key={selected} resource="events" rows={monthEvents.filter((e) => e.date === selected)} defaults={{ date: selected }} empty="No events on this day." />
    </>
  );
}
