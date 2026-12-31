export type Subtask = { id: number; goalId: number; title: string; isDone: boolean };

/**
 * With sub-tasks, progress is the share that is done. Without any, the goal is either
 * checked off (stored progress 100) or not started.
 */
export function goalProgress(subtasks: { isDone: boolean }[], checkedOff: boolean) {
  const total = subtasks.length;
  const done = subtasks.filter((s) => s.isDone).length;
  const percent = total > 0 ? Math.round((done / total) * 100) : checkedOff ? 100 : 0;
  // Compared by count: rounding would call 199 of 200 complete.
  const complete = total > 0 ? done === total : checkedOff;
  return { total, done, percent, complete };
}
