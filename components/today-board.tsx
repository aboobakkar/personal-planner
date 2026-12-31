"use client";

import { BookOpen, CalendarClock, Check, ChevronLeft, ChevronRight, Dumbbell, Flame, Footprints, GlassWater, Leaf, Lightbulb, Moon, NotebookPen, Pencil, Plus, Radio, Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useOptimistic, useRef, useState } from "react";
import { addTask, deleteHabit, deleteTask, moveTask, renameTask, restoreTask, saveHabit, setShowCompleted, setWord, toggleHabit, toggleTask } from "@/app/actions";
import { addDays, formatDate } from "@/lib/dates";
import { level, POINTS, streak } from "@/lib/game";
import { pickPriority } from "@/lib/tasks";
import { CheckButton, InlineEdit } from "./controls";
import { TrailScene } from "./scenery";
import { ThemeToggle } from "./theme";
import { showToast } from "./toast";
import { Select } from "./ui/select";
import { useSave } from "./use-save";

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
  events: { id: number; title: string; time: string }[];
  resetMonth: string;
  showCompleted: boolean;
};

type Change = { type: "task" | "habit"; id: number; done: boolean };

export function TodayBoard(props: Props) {
  const [, start] = useSave();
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
    start(
      async () => {
        apply(change);
        await (change.type === "task" ? toggleTask(change.id, change.done) : toggleHabit(change.id, change.done, props.today));
        // A finished task leaves its list, so say where it went and offer the way back.
        if (change.type === "task" && change.done) {
          const worth = props.tasks.find((t) => t.id === change.id)?.isPriority ? POINTS.priority : POINTS.task;
          showToast({ text: `Done! +${worth} points`, action: { label: "Undo", run: () => toggle({ ...change, done: false }) } });
        }
      },
      { retry: true },
    );

  const [showDone, setShowDone] = useOptimistic(props.showCompleted);
  const toggleShowDone = () =>
    start(
      async () => {
        setShowDone(!showDone);
        await setShowCompleted(!showDone);
      },
      { retry: true },
    );

  const todays = state.tasks.filter((t) => t.dueDate <= props.today);
  const priority = pickPriority(todays);
  const total = todays.length + state.habits.length;
  const done = todays.filter((t) => t.done).length + state.habits.filter((h) => h.done).length;

  const rest = state.tasks.filter((t) => t !== priority);
  const completed = rest.filter((t) => t.done);
  const open = rest.filter((t) => !t.done);
  const groups = [
    { title: "Carried over", tasks: open.filter((t) => t.dueDate < props.today) },
    { title: "Today", tasks: open.filter((t) => t.dueDate === props.today) },
    { title: "Upcoming", tasks: open.filter((t) => t.dueDate > props.today) },
  ].filter((g) => g.tasks.length > 0);

  const activeToday = done > 0 || props.activeDates.includes(props.today);
  const days = streak(activeToday ? [...props.activeDates, props.today] : props.activeDates, props.today);
  const lvl = level(state.points);

  const taskRow = (task: Task) => (
    <TaskRow key={task.id} task={task} today={props.today} onToggle={(done) => toggle({ type: "task", id: task.id, done })} />
  );

  const remaining = total - done;
  const percent = total ? Math.round((done / total) * 100) : 0;
  const pill = "glass rounded-full px-3 py-1 text-sm font-semibold";

  return (
    <div className="space-y-4">
      <header className="relative">
        <div className="relative h-[340px] p-4 sm:h-80 sm:p-5">
          <TrailScene percent={percent} />
          <div className="relative sm:max-w-[55%]">
            <DateNav today={props.today} />
            <h1 className="mt-1 font-serif text-2xl leading-tight font-semibold tracking-tight wrap-anywhere sm:text-4xl">
              {props.greeting}, <span className="sm:block">{props.name}</span>
            </h1>
            <Word year={props.year} word={props.word} />
          </div>
        </div>

        <div className="mt-3 flex min-w-0 flex-wrap items-center gap-2 sm:absolute sm:top-4 sm:right-4 sm:mt-0 sm:flex-col sm:items-end">
          <ul className="flex w-full flex-wrap gap-2 sm:w-auto sm:justify-end" aria-label="Progress">
            <li className={`${pill} flex items-center gap-1.5`}>
              <Flame className="size-4 text-orange-700 dark:text-orange-400" /> {days} day streak
            </li>
            <li className={pill}>{state.points} points</li>
            <li className={pill} title={`${lvl.title}: ${lvl.toNext} points to next level`}>
              Level {lvl.number}
            </li>
          </ul>
          {/* Shares its row on phones by shrinking, never by wrapping: that would move the page once the web font loads. */}
          <div className="glass flex min-w-0 flex-1 items-center gap-3 rounded-2xl py-1.5 pr-4 pl-2 sm:flex-none">
            <Ring done={done} total={total} />
            <div className="min-w-0 text-sm leading-snug">
              <p className="font-semibold">
                {done} of {total} done
              </p>
              <p>{total === 0 ? "Nothing planned yet." : remaining === 0 ? "You reached the top!" : `${remaining} more to the top.`}</p>
            </div>
          </div>
          <ThemeToggle account />
        </div>
      </header>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <section className="card space-y-3">
          <h2 className="card-title">Today&apos;s priority</h2>
          {priority && <ul>{taskRow(priority)}</ul>}
          <PriorityForm />
        </section>
        <section className="card space-y-3">
          <h2 className="card-title">Quick add</h2>
          <QuickAdd />
        </section>
      </div>

      <HabitsCard habits={state.habits} onToggle={(id, done) => toggle({ type: "habit", id, done })} />

      <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2">
        <section className="card space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="card-title">To-dos</h2>
            {completed.length > 0 && (
              <button type="button" className="muted min-h-10 cursor-pointer px-2 underline" aria-expanded={showDone} onClick={toggleShowDone}>
                {showDone ? "Hide" : "Show"} completed ({completed.length})
              </button>
            )}
          </div>
          {open.length === 0 && <p className="muted">Nothing else to do. Add one with Quick add.</p>}
          {groups.map((group) => (
            <div key={group.title}>
              <h3 className="muted font-semibold">{group.title}</h3>
              <ul className="space-y-1">{group.tasks.map(taskRow)}</ul>
            </div>
          ))}
          {showDone && completed.length > 0 && (
            <div>
              <h3 className="muted font-semibold">Completed</h3>
              <ul className="space-y-1">{completed.map(taskRow)}</ul>
            </div>
          )}
        </section>

        <section className="card space-y-3">
          <h2 className="card-title">Happening today</h2>
          {props.events.length === 0 && <p className="muted">Nothing on the calendar today.</p>}
          <ul className="space-y-2 empty:hidden">
            {props.events.map((event) => (
              <li key={event.id} className="flex items-baseline gap-3">
                <span className="chip shrink-0">{event.time || "All day"}</span>
                <span className="min-w-0 wrap-anywhere">{event.title}</span>
              </li>
            ))}
          </ul>
          <Link href={`/calendar?day=${props.today}`} className="btn btn-soft">
            Open calendar
          </Link>
        </section>
      </div>

      <section className="card flex items-center justify-between gap-3 py-3 sm:py-3">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-3">
          <h2 className="card-title">My {props.resetMonth} reset</h2>
          <p className="muted">Reflect, let go and begin again.</p>
        </div>
        <Link href="/reset" className="btn">
          Begin
        </Link>
      </section>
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
    <div className="relative size-12 shrink-0">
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
      <p className="absolute inset-0 flex items-center justify-center text-xs font-bold">{Math.round(fraction * 100)}%</p>
    </div>
  );
}

const shortDate = (date: string) => formatDate(date, { weekday: "short", day: "numeric", month: "short" });

function TaskRow({ task, today, onToggle }: { task: Task; today: string; onToggle: (done: boolean) => void }) {
  const [mode, setMode] = useState<"view" | "edit" | "move">("view");
  const [pending, start] = useSave();
  const tomorrow = addDays(today, 1);
  const due = task.done || task.dueDate === today ? "" : task.dueDate < today ? `from ${shortDate(task.dueDate)}` : task.dueDate === tomorrow ? "tomorrow" : shortDate(task.dueDate);

  const move = (date: string) =>
    start(
      async () => {
        await moveTask(task.id, date);
        setMode("view");
      },
      { retry: true },
    );
  const remove = () =>
    start(async () => {
      const deleted = await deleteTask(task.id);
      if (deleted) showToast({ text: `Deleted "${task.title}"`, action: { label: "Undo", run: () => start(() => restoreTask(task.id), { retry: true }) } });
    }, { retry: true });

  if (mode === "edit") {
    return (
      <li className="flex">
        <InlineEdit value={task.title} onSave={(v) => renameTask(task.id, v)} onClose={() => setMode("view")} />
      </li>
    );
  }
  return (
    <li className={pending ? "opacity-40" : ""}>
      <div className="flex items-center">
        <CheckButton className="mr-1 lg:size-8" done={task.done} label={task.title} onClick={() => onToggle(!task.done)} />
        <span className={`min-w-0 flex-1 wrap-anywhere ${task.done ? "text-slate-600 line-through dark:text-slate-300" : ""}`}>
          {task.title} {due && <span className={`chip whitespace-nowrap ${task.dueDate < today ? "chip-late" : ""}`}>{due}</span>}
        </span>
        {!task.done && (
          <button type="button" className="icon-btn max-sm:w-8 lg:size-8" aria-label={`Reschedule ${task.title}`} title="Reschedule" aria-expanded={mode === "move"} onClick={() => setMode(mode === "move" ? "view" : "move")}>
            <CalendarClock className="size-4" />
          </button>
        )}
        <button type="button" className="icon-btn max-sm:w-8 lg:size-8" aria-label={`Edit ${task.title}`} title="Edit" onClick={() => setMode("edit")}>
          <Pencil className="size-4" />
        </button>
        <button type="button" className="icon-btn max-sm:w-8 lg:size-8" aria-label={`Delete ${task.title}`} title="Delete" disabled={pending} onClick={remove}>
          <Trash2 className="size-4" />
        </button>
      </div>
      {mode === "move" && (
        <form
          className="my-1 flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            move(String(new FormData(e.currentTarget).get("date")));
          }}
        >
          {task.dueDate !== today && (
            <button type="button" className="btn btn-soft" disabled={pending} onClick={() => move(today)}>
              Today
            </button>
          )}
          {task.dueDate !== tomorrow && (
            <button type="button" className="btn btn-soft" disabled={pending} onClick={() => move(tomorrow)}>
              Tomorrow
            </button>
          )}
          <input type="date" name="date" required min={today} defaultValue={task.dueDate > today ? task.dueDate : addDays(today, 7)} aria-label={`New date for ${task.title}`} className="input min-w-36 flex-1" />
          <button className="btn" disabled={pending}>
            Move
          </button>
        </form>
      )}
    </li>
  );
}

function PriorityForm() {
  const [title, setTitle] = useState("");
  const [pending, start] = useSave();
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
  const [pending, start] = useSave();
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "n" || e.ctrlKey || e.metaKey || e.altKey) return;
      if ((e.target as Element).closest?.("input, textarea, select, dialog, [role=listbox], [role=combobox]")) return;
      e.preventDefault(); // or the letter itself lands in the field
      input.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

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
      <input value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={200} ref={input} placeholder="Add a to-do" aria-label="Task title" aria-keyshortcuts="n" title="Shortcut: N" className="input flex-[1_1_9rem]" />
      <div className="flex flex-[1_1_11rem] gap-2">
        <Select
          value={when}
          onValueChange={(v) => setWhen(v as "today" | "tomorrow")}
          aria-label="When"
          options={[{ value: "today", label: "Today" }, { value: "tomorrow", label: "Tomorrow" }]}
          className="flex-1"
        />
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
      <div className="mt-1 flex max-w-sm">
        <InlineEdit value={word} maxLength={30} onSave={setWord} onClose={() => setEditing(false)} />
      </div>
    );
  }
  return (
    <p className="font-serif italic wrap-anywhere sm:text-lg">
      My word for {year} is{" "}
      <span className="whitespace-nowrap">
      <strong className="text-xl font-semibold whitespace-normal sm:text-2xl">{word}</strong>
      <button type="button" className="icon-btn size-8 align-middle not-italic" aria-label="Edit word of the year" onClick={() => setEditing(true)}>
        <Pencil className="size-4" />
      </button>
      </span>
    </p>
  );
}

/** A picture for a habit, guessed from its name. */
const HABIT_ICONS: [RegExp, typeof Leaf][] = [
  [/walk|run|step|hike/i, Footprints],
  [/read|book/i, BookOpen],
  [/radio|podcast|music/i, Radio],
  [/learn|study/i, Lightbulb],
  [/water|drink|hydrat/i, GlassWater],
  [/gym|workout|exercise|yoga|stretch/i, Dumbbell],
  [/journal|write|diary/i, NotebookPen],
  [/sleep|bed|meditat|pray/i, Moon],
];

function HabitsCard({ habits, onToggle }: { habits: Habit[]; onToggle: (id: number, done: boolean) => void }) {
  const [managing, setManaging] = useState(false);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [pending, start] = useSave();
  const chip = "inline-flex min-h-11 max-w-full cursor-pointer items-center gap-2 rounded-full border px-4 py-1.5 text-left text-sm font-semibold transition";

  return (
    <section className="card space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="card-title">Habits</h2>
        <span className="muted mr-1 ml-auto">
          {habits.filter((h) => h.done).length} of {habits.length} done
        </span>
        {habits.length > 0 && (
          <button type="button" className="muted min-h-10 cursor-pointer px-2 underline" onClick={() => setManaging(!managing)}>
            {managing ? "Done" : "Edit"}
          </button>
        )}
      </div>

      {managing ? (
        <ul className="space-y-1">
          {habits.map((habit) => (
            <li key={habit.id} className="flex items-center gap-1">
              <HabitEditor habit={habit} />
            </li>
          ))}
        </ul>
      ) : (
        <ul className="flex flex-wrap gap-2 empty:hidden">
          {habits.map((habit) => {
            const Icon = habit.done ? Check : (HABIT_ICONS.find(([words]) => words.test(habit.name))?.[1] ?? Leaf);
            return (
              <li key={habit.id} className="max-w-full">
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={habit.done}
                  onClick={() => onToggle(habit.id, !habit.done)}
                  className={`${chip} ${habit.done ? "border-moss bg-moss text-white dark:border-moss-600 dark:bg-moss-600" : "border-moss/20 bg-white/60 hover:bg-white/90 dark:border-white/15 dark:bg-white/10 dark:hover:bg-white/20"}`}
                >
                  <Icon className="size-4 shrink-0" />
                  <span className="min-w-0 wrap-anywhere">{habit.name}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {adding ? (
        <form
          className="flex max-w-md gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              await saveHabit(null, name);
              setName("");
              setAdding(false);
            });
          }}
        >
          <input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setAdding(false)} required autoFocus maxLength={80} placeholder="New habit" aria-label="New habit" className="input" />
          <button className="btn" disabled={pending}>
            Add
          </button>
        </form>
      ) : (
        <button type="button" className={`${chip} border-dashed border-moss/50 dark:border-white/30`} onClick={() => setAdding(true)}>
          <Plus className="size-4" /> Add habit
        </button>
      )}
    </section>
  );
}

function HabitEditor({ habit }: { habit: Habit }) {
  const [editing, setEditing] = useState(false);
  const [pending, start] = useSave();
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
          if (confirm(`Delete "${habit.name}" and its history?`)) start(() => deleteHabit(habit.id), { retry: true });
        }}
      >
        <Trash2 className="size-4" />
      </button>
    </>
  );
}
