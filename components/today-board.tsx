"use client";

import { Check, ChevronLeft, ChevronRight, Flame, Pencil, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useOptimistic, useState, useTransition } from "react";
import { addTask, deleteHabit, deleteTask, renameTask, saveHabit, setWord, toggleHabit, toggleTask } from "@/app/actions";
import { addDays, formatDate } from "@/lib/dates";
import { level, POINTS, streak } from "@/lib/game";
import { ThemeToggle } from "./theme";

export type Task = { id: number; title: string; dueDate: string; isPriority: boolean; done: boolean };
export type Habit = { id: number; name: string; done: boolean };

type Props = {
  today: string;
  greeting: string;
  name: string;
  year: number;
  word: string;
  tasks: Task[];
  habits: Habit[];
  points: number;
  activeDates: string[];
  resetMonth: string;
};

type Change = { type: "task" | "habit"; id: number; done: boolean };

export function TodayBoard(props: Props) {
  const [, start] = useTransition();
  const [state, apply] = useOptimistic(
    { tasks: props.tasks, habits: props.habits, points: props.points },
    (current, change: Change) => {
      const list = change.type === "task" ? current.tasks : current.habits;
      const item = list.find((i) => i.id === change.id);
      if (!item || item.done === change.done) return current;
      const worth = "isPriority" in item ? (item.isPriority ? POINTS.priority : POINTS.task) : POINTS.habit;
      const flip = <T extends { id: number; done: boolean }>(items: T[]) =>
        items.map((i) => (i.id === change.id ? { ...i, done: change.done } : i));
      return {
        tasks: change.type === "task" ? flip(current.tasks) : current.tasks,
        habits: change.type === "habit" ? flip(current.habits) : current.habits,
        points: current.points + (change.done ? worth : -worth),
      };
    },
  );

  const toggle = (change: Change) =>
    start(async () => {
      apply(change);
      await (change.type === "task" ? toggleTask : toggleHabit)(change.id, change.done);
    });

  const todays = state.tasks.filter((t) => t.dueDate <= props.today);
  const tomorrows = state.tasks.filter((t) => t.dueDate > props.today);
  const priority = todays.find((t) => t.isPriority);
  const total = todays.length + state.habits.length;
  const done = todays.filter((t) => t.done).length + state.habits.filter((h) => h.done).length;

  const activeToday = done > 0 || props.activeDates.includes(props.today);
  const days = streak(activeToday ? [...props.activeDates, props.today] : props.activeDates, props.today);
  const lvl = level(state.points);

  const taskRow = (task: Task) => (
    <TaskRow key={task.id} task={task} overdue={task.dueDate < props.today} onToggle={(done) => toggle({ type: "task", id: task.id, done })} />
  );

  const remaining = total - done;
  const pill = "glass rounded-full px-3 py-1.5 text-sm font-semibold";

  return (
    <div className="space-y-4">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1">
          <DateNav today={props.today} />
          <h1 className="mt-2 font-serif text-4xl leading-[1.05] font-semibold tracking-tight wrap-anywhere sm:text-5xl lg:text-6xl">
            {props.greeting}, <span className="block">{props.name}</span>
          </h1>
          <Word year={props.year} word={props.word} />
        </div>

        <div className="flex min-w-0 flex-col items-start gap-2 sm:items-end">
          <ul className="flex flex-wrap gap-2 sm:justify-end" aria-label="Progress">
            <li className={`${pill} flex items-center gap-1.5`}>
              <Flame className="size-4 text-orange-600 dark:text-orange-400" /> {days} day streak
            </li>
            <li className={pill}>{state.points} points</li>
            <li className={pill} title={`${lvl.title}: ${lvl.toNext} points to next level`}>
              Level {lvl.number} · {lvl.title}
            </li>
          </ul>
          <div className="glass flex items-center gap-3 rounded-2xl p-3 pr-4">
            <Ring done={done} total={total} />
            <div className="min-w-0 text-sm">
              <p className="font-semibold">
                {done} of {total} done
              </p>
              <p>{total === 0 ? "Nothing planned yet." : remaining === 0 ? "You reached the top!" : `${remaining} more to the top.`}</p>
              <p className="muted text-xs">{lvl.toNext} points to next level</p>
            </div>
          </div>
          <ThemeToggle />
        </div>
      </header>

      {/* The gap leaves the summit and cabin in view above the cards. */}
      <section className="card mt-[clamp(1rem,18vh,10rem)] sm:mt-[clamp(1rem,34vh,22rem)] flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="card-title">My {props.resetMonth} reset</h2>
          <p className="muted">Reflect, let go and begin again.</p>
        </div>
        <Link href="/reset" className="btn">
          Begin
        </Link>
      </section>

      <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-[3fr_2fr]">
        <section className="card space-y-3">
          <h2 className="card-title">Today&apos;s priority</h2>
          {priority && <ul>{taskRow(priority)}</ul>}
          <PriorityForm />
        </section>

        <section className="card space-y-3">
          <h2 className="card-title">Quick add</h2>
          <QuickAdd />
          <ul className="space-y-1 empty:hidden">{todays.filter((t) => t !== priority).map(taskRow)}</ul>
          {tomorrows.length > 0 && (
            <>
              <h3 className="muted font-semibold">Tomorrow</h3>
              <ul className="space-y-1">{tomorrows.map(taskRow)}</ul>
            </>
          )}
        </section>
      </div>

      <HabitsCard habits={state.habits} onToggle={(id, done) => toggle({ type: "habit", id, done })} />
    </div>
  );
}

/** The arrows open the neighbouring day in the calendar. */
function DateNav({ today }: { today: string }) {
  return (
    <nav className="-ml-2 flex items-center text-sm font-medium" aria-label="Date">
      <Link href={`/calendar?day=${addDays(today, -1)}`} className="icon-btn size-8" aria-label="Previous day">
        <ChevronLeft className="size-4" />
      </Link>
      <Link href={`/calendar?day=${today}`} className="min-w-0 px-1">
        {formatDate(today, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
      </Link>
      <Link href={`/calendar?day=${addDays(today, 1)}`} className="icon-btn size-8" aria-label="Next day">
        <ChevronRight className="size-4" />
      </Link>
    </nav>
  );
}

function Ring({ done, total }: { done: number; total: number }) {
  const circumference = 2 * Math.PI * 42;
  const fraction = total ? done / total : 0;
  return (
    <div className="relative size-16 shrink-0">
      <svg viewBox="0 0 100 100" className="size-full -rotate-90" aria-hidden>
        <circle cx="50" cy="50" r="42" strokeWidth="10" className="fill-white/60 stroke-moss/15 dark:fill-white/5 dark:stroke-white/15" />
        <circle
          cx="50"
          cy="50"
          r="42"
          fill="none"
          strokeWidth="10"
          strokeLinecap="round"
          className="stroke-moss-600 transition-[stroke-dashoffset] duration-500 dark:stroke-moss-300"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - fraction)}
          opacity={fraction ? 1 : 0}
        />
      </svg>
      <p className="absolute inset-0 flex items-center justify-center text-sm font-bold">{Math.round(fraction * 100)}%</p>
    </div>
  );
}

function CheckButton({ done, label, onClick }: { done: boolean; label: string; onClick: () => void }) {
  return (
    <button type="button" role="checkbox" aria-checked={done} aria-label={label} onClick={onClick} className="flex size-10 shrink-0 cursor-pointer items-center justify-center">
      <span
        className={`flex size-6 items-center justify-center rounded-lg border-2 transition ${done ? "border-moss bg-moss text-white dark:border-moss-300 dark:bg-moss-300 dark:text-moss" : "border-moss/40 dark:border-slate-400"}`}
      >
        {done && <Check className="size-4" />}
      </span>
    </button>
  );
}

/** A title that turns into an input for renaming. */
function InlineEdit({ value, onSave, onClose, maxLength = 200 }: { value: string; onSave: (v: string) => Promise<void>; onClose: () => void; maxLength?: number }) {
  const [pending, start] = useTransition();
  return (
    <form
      className="flex min-w-0 flex-1 gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const next = String(new FormData(e.currentTarget).get("value"));
        start(async () => {
          await onSave(next);
          onClose();
        });
      }}
    >
      <input name="value" defaultValue={value} required maxLength={maxLength} autoFocus className="input" aria-label="Name" onKeyDown={(e) => e.key === "Escape" && onClose()} />
      <button className="btn" disabled={pending}>
        Save
      </button>
    </form>
  );
}

function TaskRow({ task, overdue, onToggle }: { task: Task; overdue: boolean; onToggle: (done: boolean) => void }) {
  const [editing, setEditing] = useState(false);
  const [pending, start] = useTransition();

  return (
    <li className={`flex items-center gap-1 ${pending ? "opacity-40" : ""}`}>
      {editing ? (
        <InlineEdit value={task.title} onSave={(v) => renameTask(task.id, v)} onClose={() => setEditing(false)} />
      ) : (
        <>
          <CheckButton done={task.done} label={task.title} onClick={() => onToggle(!task.done)} />
          <span className={`min-w-0 flex-1 wrap-anywhere ${task.done ? "text-slate-600 line-through dark:text-slate-400" : ""}`}>
            {task.title} {overdue && !task.done && <span className="chip">carried over</span>}
          </span>
          <button type="button" className="icon-btn" aria-label={`Edit ${task.title}`} onClick={() => setEditing(true)}>
            <Pencil className="size-4" />
          </button>
          <button type="button" className="icon-btn" aria-label={`Delete ${task.title}`} onClick={() => start(() => deleteTask(task.id))}>
            <Trash2 className="size-4" />
          </button>
        </>
      )}
    </li>
  );
}

function PriorityForm() {
  const [title, setTitle] = useState("");
  const [pending, start] = useTransition();
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          await addTask(title, "today", true);
          setTitle("");
        });
      }}
    >
      <input value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={200} placeholder="The one thing that matters" aria-label="Today's priority" className="input" />
      <button className="btn" disabled={pending}>
        Set
      </button>
    </form>
  );
}

function QuickAdd() {
  const [title, setTitle] = useState("");
  const [when, setWhen] = useState<"today" | "tomorrow">("today");
  const [pending, start] = useTransition();
  return (
    <form
      className="flex flex-wrap gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          await addTask(title, when);
          setTitle("");
        });
      }}
    >
      <input value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={200} placeholder="Add a to-do" aria-label="Task title" className="input flex-[1_1_9rem]" />
      <div className="flex flex-[1_1_11rem] gap-2">
        <select value={when} onChange={(e) => setWhen(e.target.value as "today" | "tomorrow")} aria-label="When" className="input flex-1">
          <option value="today">Today</option>
          <option value="tomorrow">Tomorrow</option>
        </select>
        <button className="btn" disabled={pending}>
          <Plus className="size-4" /> Add
        </button>
      </div>
    </form>
  );
}

function Word({ year, word }: { year: number; word: string }) {
  const [editing, setEditing] = useState(false);
  if (editing) {
    return (
      <div className="mt-3 flex max-w-sm">
        <InlineEdit value={word} maxLength={30} onSave={setWord} onClose={() => setEditing(false)} />
      </div>
    );
  }
  return (
    <p className="mt-2 font-serif text-lg italic wrap-anywhere">
      My word for {year} is{" "}
      <span className="whitespace-nowrap">
      <strong className="text-2xl font-semibold whitespace-normal">{word}</strong>
      <button type="button" className="icon-btn size-8 align-middle not-italic" aria-label="Edit word of the year" onClick={() => setEditing(true)}>
        <Pencil className="size-4" />
      </button>
      </span>
    </p>
  );
}

function HabitsCard({ habits, onToggle }: { habits: Habit[]; onToggle: (id: number, done: boolean) => void }) {
  const [managing, setManaging] = useState(false);
  const [name, setName] = useState("");
  const [pending, start] = useTransition();

  return (
    <section className="card space-y-2">
      <div className="flex items-center justify-between">
        <h2 className="card-title">Habits</h2>
        <span className="muted mr-1 ml-auto">
          {habits.filter((h) => h.done).length} of {habits.length} done
        </span>
        <button type="button" className="muted min-h-10 cursor-pointer px-2 underline" onClick={() => setManaging(!managing)}>
          {managing ? "Done" : "Edit"}
        </button>
      </div>
      {habits.length === 0 && <p className="muted">No habits yet. Tap Edit to add one.</p>}
      <ul className="space-y-1">
        {habits.map((habit) => (
          <li key={habit.id} className="flex items-center gap-1">
            {managing ? (
              <HabitEditor habit={habit} />
            ) : (
              <>
                <CheckButton done={habit.done} label={habit.name} onClick={() => onToggle(habit.id, !habit.done)} />
                <span className={`min-w-0 flex-1 wrap-anywhere ${habit.done ? "text-slate-600 line-through dark:text-slate-400" : ""}`}>{habit.name}</span>
              </>
            )}
          </li>
        ))}
      </ul>
      {managing && (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              await saveHabit(null, name);
              setName("");
            });
          }}
        >
          <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} placeholder="New habit" aria-label="New habit" className="input" />
          <button className="btn" disabled={pending}>
            Add
          </button>
        </form>
      )}
    </section>
  );
}

function HabitEditor({ habit }: { habit: Habit }) {
  const [editing, setEditing] = useState(false);
  const [pending, start] = useTransition();
  if (editing) return <InlineEdit value={habit.name} maxLength={80} onSave={(v) => saveHabit(habit.id, v)} onClose={() => setEditing(false)} />;
  return (
    <>
      <span className="min-w-0 flex-1 pl-2 wrap-anywhere">{habit.name}</span>
      <button type="button" className="icon-btn" aria-label={`Rename ${habit.name}`} onClick={() => setEditing(true)}>
        <Pencil className="size-4" />
      </button>
      <button
        type="button"
        className="icon-btn"
        aria-label={`Delete ${habit.name}`}
        disabled={pending}
        onClick={() => {
          if (confirm(`Delete "${habit.name}" and its history?`)) start(() => deleteHabit(habit.id));
        }}
      >
        <Trash2 className="size-4" />
      </button>
    </>
  );
}
