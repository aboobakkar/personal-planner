type PriorityTask = { id: number; isPriority: boolean; done: boolean };

/**
 * The task shown as today's priority: the newest open one, or else the newest one already finished.
 * A finished priority must never hide an open one.
 */
export function pickPriority<T extends PriorityTask>(tasks: T[]): T | undefined {
  const newest = (list: T[]) => list.reduce<T | undefined>((best, t) => (!best || t.id > best.id ? t : best), undefined);
  const priorities = tasks.filter((t) => t.isPriority);
  return newest(priorities.filter((t) => !t.done)) ?? newest(priorities);
}
