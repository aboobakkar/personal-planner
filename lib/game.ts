import { addDays } from "./dates";

export const POINTS = { task: 10, priority: 20, habit: 5, subtask: 5, review: 50 } as const;
const LEVELS = ["Seedling", "Sprout", "Explorer", "Builder", "Trailblazer", "Summit"];

export function level(points: number) {
  const n = Math.floor(points / 100) + 1;
  return { number: n, title: LEVELS[Math.min(n, LEVELS.length) - 1], toNext: 100 - (points % 100) };
}

export function longestStreak(activeDates: Iterable<string>): number {
  const days = new Set(activeDates);
  let best = 0;
  for (const day of days) {
    if (days.has(addDays(day, -1))) continue;
    let count = 1;
    while (days.has(addDays(day, count))) count++;
    best = Math.max(best, count);
  }
  return best;
}

/** Consecutive active days ending today, or yesterday if today has nothing yet. */
export function streak(activeDates: Iterable<string>, today: string): number {
  const days = new Set(activeDates);
  let cursor = days.has(today) ? today : addDays(today, -1);
  let count = 0;
  while (days.has(cursor)) {
    count++;
    cursor = addDays(cursor, -1);
  }
  return count;
}
