"use client";

import { ChevronDown, Pencil, Plus, Trash2 } from "lucide-react";
import { useId, useOptimistic, useState } from "react";
import { addSubtask, deleteSubtask, renameSubtask, setGoalDone, toggleSubtask } from "@/app/actions";
import { goalProgress, type Subtask } from "@/lib/goals";
import { CheckButton, InlineEdit } from "./controls";
import { useSave } from "./use-save";

/** The lower half of a goal card: progress bar and the collapsible sub-task list. */
export function GoalProgress({ goalId, title, checkedOff, subtasks }: { goalId: number; title: string; checkedOff: boolean; subtasks: Subtask[] }) {
  const [open, setOpen] = useState(false);
  const [, start] = useSave();
  const [items, applyItem] = useOptimistic(subtasks, (current, change: { id: number; isDone: boolean }) =>
    current.map((s) => (s.id === change.id ? { ...s, isDone: change.isDone } : s)),
  );
  const [checked, applyChecked] = useOptimistic(checkedOff);
  const listId = useId();
  const { total, done, percent, complete } = goalProgress(items, checked);

  return (
    <div className="mt-3 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <p className="muted" aria-live="polite">
          {total > 0 ? `${done} of ${total} done · ${percent}%` : `${percent}%`}
        </p>
        {complete && <span className="chip">Completed 🎉</span>}
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-moss/15 dark:bg-white/15" role="progressbar" aria-label={`${title} progress`} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full rounded-full bg-moss-600 transition-[width] duration-500 dark:bg-moss-300" style={{ width: `${percent}%` }} />
      </div>

      {total === 0 && (
        <div className="flex items-center gap-1">
          <CheckButton
            done={checked}
            label={`Mark ${title} complete`}
            onClick={() =>
              start(async () => {
                applyChecked(!checked);
                await setGoalDone(goalId, !checked);
              }, { retry: true })
            }
          />
          <p className="muted min-w-0 flex-1">{checked ? "Checked off." : "Add sub-tasks to track progress, or check it off."}</p>
        </div>
      )}

      <button type="button" className="muted flex min-h-10 cursor-pointer items-center gap-1 font-semibold" aria-expanded={open} aria-controls={listId} onClick={() => setOpen(!open)}>
        <ChevronDown className={`size-4 transition-transform ${open ? "rotate-180" : ""}`} />
        {total > 0 ? `Sub-tasks (${total})` : "Add sub-tasks"}
      </button>

      {open && (
        <div id={listId} className="space-y-2">
          <ul className="space-y-1 empty:hidden">
            {items.map((subtask) => (
              <SubtaskRow
                key={subtask.id}
                subtask={subtask}
                onToggle={(isDone) =>
                  start(async () => {
                    applyItem({ id: subtask.id, isDone });
                    await toggleSubtask(subtask.id, isDone);
                  }, { retry: true })
                }
              />
            ))}
          </ul>
          <AddSubtask goalId={goalId} />
        </div>
      )}
    </div>
  );
}

function SubtaskRow({ subtask, onToggle }: { subtask: Subtask; onToggle: (isDone: boolean) => void }) {
  const [editing, setEditing] = useState(false);
  const [pending, start] = useSave();

  if (editing) {
    return (
      <li className="flex">
        <InlineEdit value={subtask.title} onSave={(v) => renameSubtask(subtask.id, v)} onClose={() => setEditing(false)} />
      </li>
    );
  }
  return (
    <li className={`flex items-center ${pending ? "opacity-40" : ""}`}>
      <CheckButton done={subtask.isDone} label={subtask.title} onClick={() => onToggle(!subtask.isDone)} />
      <span className={`min-w-0 flex-1 wrap-anywhere ${subtask.isDone ? "text-slate-600 line-through dark:text-slate-300" : ""}`}>{subtask.title}</span>
      <button type="button" className="icon-btn" aria-label={`Rename ${subtask.title}`} onClick={() => setEditing(true)}>
        <Pencil className="size-4" />
      </button>
      <button type="button" className="icon-btn" aria-label={`Delete ${subtask.title}`} disabled={pending} onClick={() => start(() => deleteSubtask(subtask.id), { retry: true })}>
        <Trash2 className="size-4" />
      </button>
    </li>
  );
}

function AddSubtask({ goalId }: { goalId: number }) {
  const [title, setTitle] = useState("");
  const [pending, start] = useSave();
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (pending) return;
        start(async () => {
          await addSubtask(goalId, title);
          setTitle("");
        });
      }}
    >
      {/* Stays enabled while saving, so focus is kept for typing the next one. */}
      <input value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={200} placeholder="+ Add sub-task" aria-label={"New sub-task"} className="input" />
      <button className="btn" disabled={pending} aria-label="Add sub-task">
        <Plus className="size-4" /> Add
      </button>
    </form>
  );
}
