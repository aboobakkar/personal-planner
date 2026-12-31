import { Check, Lock } from "lucide-react";
import { level, POINTS } from "@/lib/game";
import { monthName } from "@/lib/dates";

export type Milestone = { title: string; detail: string; reached: boolean };

const RULES = [
  ["To-do", POINTS.task],
  ["Today's priority", POINTS.priority],
  ["Habit", POINTS.habit],
  ["Goal sub-task", POINTS.subtask],
  ["Monthly review", POINTS.review],
] as const;

type Props = {
  points: number;
  streakDays: number;
  year: number;
  /** Share of the planner year that has passed, 0 to 100. */
  elapsed: number;
  months: { month: string; points: number; current: boolean }[];
  milestones: Milestone[];
};

export function JourneyOverview({ points, streakDays, year, elapsed, months, milestones }: Props) {
  const lvl = level(points);
  const best = Math.max(1, ...months.map((m) => m.points));

  return (
    <div className="mb-8 space-y-4">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-[3fr_2fr]">
        <section className="card flex flex-col justify-center gap-3">
          <div className="flex flex-col gap-1 sm:flex-row sm:flex-wrap sm:items-baseline sm:justify-between sm:gap-2">
            <h2 className="card-title">
              Level {lvl.number} · {lvl.title}
            </h2>
            <p className="muted">
              {points} points · {streakDays} day streak
            </p>
          </div>
          <div className="h-3 overflow-hidden rounded-full bg-moss/15 dark:bg-white/15" role="progressbar" aria-label="Progress to next level" aria-valuenow={100 - lvl.toNext} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full rounded-full bg-moss-600 dark:bg-moss-300" style={{ width: `${100 - lvl.toNext}%` }} />
          </div>
          <p className="muted">
            {lvl.toNext} points to level {lvl.number + 1}
          </p>
        </section>

        <section className="card">
          <h2 className="card-title mb-1">How points work</h2>
          <dl className="text-sm">
            {RULES.map(([label, value]) => (
              <div key={label} className="flex justify-between gap-3">
                <dt>{label}</dt>
                <dd className="font-semibold">+{value}</dd>
              </div>
            ))}
          </dl>
          <p className="muted mt-1 text-xs">100 points make a level.</p>
        </section>
      </div>

      <section className="card space-y-3">
        <div className="flex flex-col gap-1 sm:flex-row sm:flex-wrap sm:items-baseline sm:justify-between sm:gap-2">
          <h2 className="card-title">Your {year} range</h2>
          <p className="muted">{elapsed === 0 ? "The climb starts on 1 January." : `${elapsed}% of the year walked`}</p>
        </div>
        {/* One peak per month, taller the more points it earned. */}
        <ol className="grid grid-cols-12 items-end gap-px sm:gap-1">
          {months.map((m) => (
            <li key={m.month} className="min-w-0 text-center" aria-label={`${monthName(m.month)}: ${m.points} points`} title={`${monthName(m.month)}: ${m.points} points`}>
              <div className="flex h-24 items-end">
                <div
                  className={`w-full [clip-path:polygon(50%_0,100%_100%,0_100%)] ${m.current ? "bg-moss-600 dark:bg-moss-300" : m.points ? "bg-[#8a6fa8]" : "bg-[#8a6fa8]/35"}`}
                  style={{ height: `${25 + Math.round((m.points / best) * 75)}%` }}
                />
              </div>
              <span className={`text-xs ${m.current ? "font-bold" : ""}`} aria-hidden>
                {monthName(m.month, { month: "narrow" })}
              </span>
            </li>
          ))}
        </ol>
        <div className="h-2 overflow-hidden rounded-full bg-moss/15 dark:bg-white/15" role="progressbar" aria-label={`${year} elapsed`} aria-valuenow={elapsed} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full rounded-full bg-moss-600 dark:bg-moss-300" style={{ width: `${elapsed}%` }} />
        </div>
      </section>

      <section>
        <h2 className="section-title">
          Milestones · {milestones.filter((m) => m.reached).length} of {milestones.length}
        </h2>
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
          {milestones.map((m) => (
            <li key={m.title} className="card flex items-start gap-2">
              <span className={`flex size-8 shrink-0 items-center justify-center rounded-full ${m.reached ? "bg-moss text-white dark:bg-moss-600" : "bg-moss/10 dark:bg-white/10"}`}>
                {m.reached ? <Check className="size-4" /> : <Lock className="size-4 opacity-60" />}
              </span>
              <span className="min-w-0 wrap-anywhere">
                <span className="block text-sm font-semibold">{m.title}</span>
                <span className="muted block text-xs">{m.detail}</span>
                <span className="sr-only">{m.reached ? "Reached" : "Not yet reached"}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
