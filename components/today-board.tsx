"use client";

import { Check, Flame, Pencil, Plus, Star, Trash2, Trophy } from "lucide-react";
import Link from "next/link";
import { useOptimistic, useState, useTransition } from "react";
import { addTask, deleteHabit, deleteTask, renameTask, saveHabit, setWord, toggleHabit, toggleTask } from "@/app/actions";
import { level, POINTS, streak } from "@/lib/game";

export type Task = { id: number; title: string; dueDate: string; isPriority: boolean; done: boolean };
export type Habit = { id: number; name: string; done: boolean };

type Props = {
  today: string;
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

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
      <WordCard year={props.year} word={props.word} />

      <section className="card flex items-center gap-4">
        <Ring done={done} total={total} />
        <div className="min-w-0 flex-1 space-y-2">
          <p className="flex items-center gap-2 text-sm">
            <Flame className="size-4 shrink-0 text-orange-500" /> <strong>{days}</strong> day streak
          </p>
          <p className="flex items-center gap-2 text-sm">
            <Star className="size-4 shrink-0 text-amber-500" /> <strong>{state.points}</strong> points
          </p>
          <p className="flex items-center gap-2 text-sm">
            <Trophy className="size-4 shrink-0 text-violet-500" />
            <span className="chip">
              Level {lvl.number} · {lvl.title}
            </span>
          </p>
          <p className="muted">{lvl.toNext} points to next level</p>
        </div>
      </section>

      <section className="card flex items-center justify-between gap-3 bg-linear-to-br from-violet-100/80 to-pink-100/80 dark:from-violet-500/20 dark:to-pink-500/10">
        <div className="min-w-0">
          <h2 className="font-semibold">My {props.resetMonth} reset</h2>
          <p className="muted">Reflect, let go and begin again.</p>
        </div>
        <Link href="/reset" className="btn">
          Begin
        </Link>
      </section>

      <section className="card space-y-3">
        <h2 className="card-title">Today&apos;s priority</h2>
        {priority && <ul>{taskRow(priority)}</ul>}
        <PriorityForm />
      </section>

      <section className="card space-y-3">
        <h2 className="card-title">Quick add</h2>
        <QuickAdd />
        <ul className="space-y-1">{todays.filter((t) => t !== priority).map(taskRow)}</ul>
        {tomorrows.length > 0 && (
          <>
            <h3 className="muted font-semibold">Tomorrow</h3>
            <ul className="space-y-1">{tomorrows.map(taskRow)}</ul>
          </>
        )}
      </section>

      <HabitsCard habits={state.habits} onToggle={(id, done) => toggle({ type: "habit", id, done })} />
    </div>
  );
}

function Ring({ done, total }: { done: number; total: number }) {
  const circumference = 2 * Math.PI * 42;
  const fraction = total ? done / total : 0;
  return (
    <div className="relative size-28 shrink-0">
      <svg viewBox="0 0 100 100" className="size-full -rotate-90" aria-hidden>
        <circle cx="50" cy="50" r="42" fill="none" strokeWidth="10" className="stroke-slate-200 dark:stroke-white/10" />
        <circle
          cx="50"
          cy="50"
          r="42"
          fill="none"
          strokeWidth="10"
          strokeLinecap="round"
          className="stroke-violet-500 transition-[stroke-dashoffset] duration-500"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - fraction)}
          opacity={fraction ? 1 : 0}
        />
      </svg>
      <p className="absolute inset-0 flex flex-col items-center justify-center text-center leading-tight">
        <strong className="text-lg">
          {done} of {total}
        </strong>
        <span className="muted text-xs">done</span>
      </p>
    </div>
  );
}

function CheckButton({ done, label, onClick }: { done: boolean; label: string; onClick: () => void }) {
  return (
    <button type="button" role="checkbox" aria-checked={done} aria-label={label} onClick={onClick} className="flex size-10 shrink-0 cursor-pointer items-center justify-center">
      <span
        className={`flex size-6 items-center justify-center rounded-lg border-2 transition ${done ? "border-violet-600 bg-violet-600 text-white" : "border-slate-300 dark:border-slate-600"}`}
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
          <span className={`min-w-0 flex-1 wrap-anywhere ${task.done ? "text-slate-400 line-through" : ""}`}>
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
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          await addTask(title, when);
          setTitle("");
        });
      }}
    >
      <input value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={200} placeholder="Add a to-do" aria-label="Task title" className="input" />
      <div className="flex gap-2">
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

function WordCard({ year, word }: { year: number; word: string }) {
  const [editing, setEditing] = useState(false);
  return (
    <section className="card flex flex-col justify-center">
      <p className="muted">My word for {year} is</p>
      {editing ? (
        <div className="mt-1 flex">
          <InlineEdit value={word} maxLength={30} onSave={setWord} onClose={() => setEditing(false)} />
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <p className="min-w-0 bg-linear-to-r from-violet-600 to-pink-500 bg-clip-text text-3xl font-bold wrap-anywhere text-transparent">{word}</p>
          <button type="button" className="icon-btn" aria-label="Edit word of the year" onClick={() => setEditing(true)}>
            <Pencil className="size-4" />
          </button>
        </div>
      )}
    </section>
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
                <span className={`min-w-0 flex-1 wrap-anywhere ${habit.done ? "text-slate-400 line-through" : ""}`}>{habit.name}</span>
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
