"use server";

import { and, eq, inArray, isNotNull, isNull, lt, max, sql } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { getOptions } from "@/db/options";
import { asUser, type Scope } from "@/db/planner";
import * as schema from "@/db/planner-schema";
import { requireUser } from "@/lib/auth";
import { addDays, isDate, isTimeZone } from "@/lib/dates";
import { POINTS } from "@/lib/game";
import { CURRENCIES } from "@/lib/money";
import { isOptionGroup, OPTION_GROUPS } from "@/lib/options";
import { parseField } from "@/lib/parse";
import { RESOURCES, type Field, type ResourceName } from "@/lib/resources";
import { DEFAULT_CATEGORIES, LIFE_CATEGORIES, STARTER_HABITS } from "@/lib/starters";

const { goals, goalSubtasks, habitLogs, habits, plannerOptions, planningYears, pointEvents, preferences, tasks } = schema;

export type ActionResult = { error?: string };

function cleanId(id: unknown): number {
  if (!Number.isSafeInteger(id) || (id as number) < 1) throw new Error("Invalid id");
  return id as number;
}

function cleanText(value: unknown, max = 200): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

/* ---------- Generic records (journal, goals, money, …) ---------- */

type AnyTable = PgTable & { id: PgColumn; userId: PgColumn };

const TABLES: Record<ResourceName, AnyTable> = {
  journal: schema.journal,
  goals: schema.goals,
  content: schema.content,
  transactions: schema.transactions,
  healthLogs: schema.healthLogs,
  reviews: schema.reviews,
  events: schema.events,
  monthPlans: schema.monthPlans,
  visionItems: schema.visionItems,
};

/** Resources with one row per date/month: adding again fills in the existing row. */
const UNIQUE: Partial<Record<ResourceName, string>> = { healthLogs: "date", reviews: "month", monthPlans: "month" };

function resourceFor(name: unknown) {
  if (typeof name !== "string" || !Object.hasOwn(RESOURCES, name)) throw new Error("Unknown resource");
  const key = name as ResourceName;
  return { key, table: TABLES[key], fields: RESOURCES[key].fields as Field[] };
}

export async function saveRecord(resource: ResourceName, id: number | null, formData: FormData): Promise<ActionResult> {
  await requireUser();
  const { key, table, fields } = resourceFor(resource);
  const recordId = id === null ? null : cleanId(id);
  const unique = UNIQUE[key];
  let invalid: string | undefined;
  try {
    await asUser(async (scope) => {
      const { tx, userId, mine, profile } = scope;
      // An edited record may keep a choice that was since renamed or deleted in Settings.
      let current: Record<string, unknown> = {};
      if (recordId !== null && fields.some((f) => f.group)) {
        [current = {}] = await tx.select().from(table).where(mine(table, eq(table.id, recordId)));
      }
      const options = await getOptions(scope);
      // Only the fields of the form are read, so a request cannot set an owner or anything else.
      const values: Record<string, string | number | null> = {};
      try {
        for (const field of fields) {
          const choices = field.group && [...(options[field.group] ?? []), String(current[field.name] ?? "")];
          values[field.name] = parseField(choices ? { ...field, options: choices } : field, formData.get(field.name));
        }
      } catch (error) {
        invalid = (error as Error).message;
        return;
      }

      if (recordId !== null) {
        const saved = await tx.update(table).set(values).where(mine(table, eq(table.id, recordId))).returning({ id: table.id });
        if (saved.length === 0) return; // deleted on another device
      } else {
        const row = { ...values, userId, ...(key === "goals" && { year: profile.year }) };
        const insert = tx.insert(table).values(row);
        if (unique) {
          const filled = Object.fromEntries(Object.entries(values).filter(([, v]) => v !== "" && v !== null));
          const target = (table as unknown as Record<string, PgColumn>)[unique];
          await insert.onConflictDoUpdate({ target: [table.userId, target], set: filled });
        } else {
          await insert;
        }
      }
      if (key === "reviews" && ["wins", "challenges", "lessons", "letGo", "nextFocus"].some((f) => values[f])) {
        await tx
          .insert(pointEvents)
          .values({ userId, source: `review:${values.month}`, points: POINTS.review, date: profile.today })
          .onConflictDoNothing();
      }
    });
  } catch (error) {
    unstable_rethrow(error);
    console.error((error as Error).message);
    return { error: unique ? `Could not save. Is there already a ${RESOURCES[key].noun} for that ${unique}?` : "Could not save." };
  }
  if (invalid) return { error: invalid };
  refresh();
  return {};
}

export async function deleteRecord(resource: ResourceName, id: number) {
  await requireUser();
  const { table } = resourceFor(resource);
  await asUser(({ tx, mine }) => tx.delete(table).where(mine(table, eq(table.id, cleanId(id)))));
  refresh();
}

/* ---------- Tasks ---------- */

/** Deleted tasks stay for a while so that they can be brought back. Everything else treats them as gone. */
const KEEP_DELETED = sql`now() - interval '30 days'`;
const isKept = isNull(tasks.deletedAt);
const openPriority = and(eq(tasks.isPriority, true), eq(tasks.done, false), isKept);

/** One at a time per user, until the transaction ends, so two requests cannot both decide which task is the priority. */
const lockPriority = ({ tx, userId }: Scope) => tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${userId}, 0))`);

export async function addTask(title: string, when: "today" | "tomorrow", priority = false) {
  await requireUser();
  const name = cleanText(title);
  if (!name) return;
  await asUser(async (scope) => {
    const { tx, userId, mine, profile } = scope;
    const dueDate = when === "tomorrow" ? addDays(profile.today, 1) : profile.today;
    if (priority) {
      // Only one open priority at a time; the old one stays as a normal task.
      await lockPriority(scope);
      await tx.update(tasks).set({ isPriority: false }).where(mine(tasks, openPriority));
    }
    await tx.insert(tasks).values({ userId, title: name, dueDate, isPriority: priority === true });
  });
  refresh();
}

/** Asking for the state a task is already in changes nothing, so repeated requests are harmless. */
export async function toggleTask(id: number, done: boolean) {
  await requireUser();
  const taskId = cleanId(id);
  const source = `task:${taskId}`;
  await asUser(async (scope) => {
    const { tx, userId, mine, profile } = scope;
    const { today } = profile;
    await lockPriority(scope);
    const [task] = await tx.select().from(tasks).where(mine(tasks, eq(tasks.id, taskId), isKept)).for("update");
    if (!task || task.done === (done === true)) return;
    if (done === true) {
      await tx.update(tasks).set({ done: true, doneDate: today }).where(mine(tasks, eq(tasks.id, taskId)));
      await tx
        .insert(pointEvents)
        .values({ userId, source, points: task.isPriority ? POINTS.priority : POINTS.task, date: today })
        .onConflictDoNothing();
    } else {
      // A reopened priority steps back to a normal task if another one has taken its place.
      const [other] = task.isPriority ? await tx.select({ id: tasks.id }).from(tasks).where(mine(tasks, openPriority)).limit(1) : [];
      await tx
        .update(tasks)
        .set({ done: false, doneDate: null, isPriority: task.isPriority && !other })
        .where(mine(tasks, eq(tasks.id, taskId)));
      await tx.delete(pointEvents).where(mine(pointEvents, eq(pointEvents.source, source)));
    }
  });
  refresh();
}

export async function renameTask(id: number, title: string) {
  await requireUser();
  const name = cleanText(title);
  if (!name) return;
  await asUser(({ tx, mine }) => tx.update(tasks).set({ title: name }).where(mine(tasks, eq(tasks.id, cleanId(id)), isKept)));
  refresh();
}

/** Reschedules an open task. */
export async function moveTask(id: number, date: string) {
  await requireUser();
  await asUser(async ({ tx, mine, profile }) => {
    if (!isDate(date) || date < profile.today) throw new Error("Tasks can only move to today or later");
    await tx.update(tasks).set({ dueDate: date }).where(mine(tasks, eq(tasks.id, cleanId(id)), eq(tasks.done, false), isKept));
  });
  refresh();
}

/** Points already earned are kept. Says whether there was anything to delete, so that it can be undone. */
export async function deleteTask(id: number): Promise<boolean> {
  await requireUser();
  const deleted = await asUser(async ({ tx, mine }) => {
    await tx.delete(tasks).where(mine(tasks, lt(tasks.deletedAt, KEEP_DELETED)));
    return tx.update(tasks).set({ deletedAt: new Date() }).where(mine(tasks, eq(tasks.id, cleanId(id)), isKept)).returning({ id: tasks.id });
  });
  refresh();
  return deleted.length > 0;
}

/** Undoes `deleteTask`. */
export async function restoreTask(id: number) {
  await requireUser();
  const taskId = cleanId(id);
  await asUser(async (scope) => {
    const { tx, mine } = scope;
    await lockPriority(scope);
    const [task] = await tx.select().from(tasks).where(mine(tasks, eq(tasks.id, taskId), isNotNull(tasks.deletedAt))).for("update");
    if (!task) return;
    const [other] = await tx.select({ id: tasks.id }).from(tasks).where(mine(tasks, openPriority)).limit(1);
    await tx
      .update(tasks)
      .set({ deletedAt: null, isPriority: task.isPriority && (task.done || !other) })
      .where(mine(tasks, eq(tasks.id, taskId)));
  });
  refresh();
}

/* ---------- Habits ---------- */

/** `date` is the day the page was showing: a tick just after midnight still counts for the day it was made on. */
export async function toggleHabit(id: number, done: boolean, date: string) {
  await requireUser();
  const habitId = cleanId(id);
  const source = `habit:${habitId}:${date}`;
  await asUser(async ({ tx, userId, mine, profile: { today } }) => {
    if (date !== today && date !== addDays(today, -1)) throw new Error("Habits can only be changed for today or yesterday");
    if (done === true) {
      const [habit] = await tx.select({ id: habits.id }).from(habits).where(mine(habits, eq(habits.id, habitId))).for("share");
      if (!habit) return; // deleted on another device
      await tx.insert(habitLogs).values({ userId, habitId, date }).onConflictDoNothing();
      await tx.insert(pointEvents).values({ userId, source, points: POINTS.habit, date }).onConflictDoNothing();
    } else {
      await tx.delete(habitLogs).where(mine(habitLogs, eq(habitLogs.habitId, habitId), eq(habitLogs.date, date)));
      await tx.delete(pointEvents).where(mine(pointEvents, eq(pointEvents.source, source)));
    }
  });
  refresh();
}

export async function saveHabit(id: number | null, name: string) {
  await requireUser();
  const value = cleanText(name, 80);
  if (!value) return;
  await asUser(async ({ tx, userId, mine }) => {
    if (id === null) await tx.insert(habits).values({ userId, name: value });
    else await tx.update(habits).set({ name: value }).where(mine(habits, eq(habits.id, cleanId(id))));
  });
  refresh();
}

export async function deleteHabit(id: number) {
  await requireUser();
  await asUser(({ tx, mine }) => tx.delete(habits).where(mine(habits, eq(habits.id, cleanId(id)))));
  refresh();
}

/* ---------- Goals and their sub-tasks ---------- */

/** Checks off a goal that has no sub-tasks. With sub-tasks, progress comes from them instead. */
export async function setGoalDone(id: number, done: boolean) {
  await requireUser();
  await asUser(({ tx, mine }) => tx.update(goals).set({ progress: done === true ? 100 : 0 }).where(mine(goals, eq(goals.id, cleanId(id)))));
  refresh();
}

export async function addSubtask(goalId: number, title: string) {
  await requireUser();
  const parent = cleanId(goalId);
  const name = cleanText(title);
  if (!name) return;
  await asUser(async ({ tx, userId, mine }) => {
    const [{ last }] = await tx.select({ last: max(goalSubtasks.sortOrder) }).from(goalSubtasks).where(mine(goalSubtasks, eq(goalSubtasks.goalId, parent)));
    // The database refuses a goal that is not this user's.
    await tx.insert(goalSubtasks).values({ userId, goalId: parent, title: name, sortOrder: (last ?? 0) + 1 });
  });
  refresh();
}

export async function toggleSubtask(id: number, done: boolean) {
  await requireUser();
  const subtaskId = cleanId(id);
  const source = `subtask:${subtaskId}`;
  await asUser(async ({ tx, userId, mine, profile }) => {
    const [subtask] = await tx
      .update(goalSubtasks)
      .set({ isDone: done === true })
      .where(mine(goalSubtasks, eq(goalSubtasks.id, subtaskId)))
      .returning({ isDone: goalSubtasks.isDone });
    if (!subtask) return;
    if (subtask.isDone) {
      await tx.insert(pointEvents).values({ userId, source, points: POINTS.subtask, date: profile.today }).onConflictDoNothing();
    } else {
      await tx.delete(pointEvents).where(mine(pointEvents, eq(pointEvents.source, source)));
    }
  });
  refresh();
}

export async function renameSubtask(id: number, title: string) {
  await requireUser();
  const name = cleanText(title);
  if (!name) return;
  await asUser(({ tx, mine }) => tx.update(goalSubtasks).set({ title: name }).where(mine(goalSubtasks, eq(goalSubtasks.id, cleanId(id)))));
  refresh();
}

/** Points already earned are kept, as with tasks. */
export async function deleteSubtask(id: number) {
  await requireUser();
  await asUser(({ tx, mine }) => tx.delete(goalSubtasks).where(mine(goalSubtasks, eq(goalSubtasks.id, cleanId(id)))));
  refresh();
}

/* ---------- Dropdown options (Settings) ---------- */

const sameLabel = (group: string, label: string) => and(eq(plannerOptions.groupKey, group), sql`lower(${plannerOptions.label}) = lower(${label})`);

export async function addOption(group: string, label: string): Promise<ActionResult> {
  await requireUser();
  if (!isOptionGroup(group)) throw new Error("Unknown list");
  const name = cleanText(label, 40);
  if (!name) return { error: "Type a name first." };
  const result = await asUser(async ({ tx, userId, mine }): Promise<ActionResult> => {
    const [existing] = await tx.select().from(plannerOptions).where(mine(plannerOptions, sameLabel(group, name)));
    if (existing?.isActive) return { error: `"${existing.label}" is already in this list.` };
    const [{ last }] = await tx.select({ last: max(plannerOptions.sortOrder) }).from(plannerOptions).where(mine(plannerOptions, eq(plannerOptions.groupKey, group)));
    const sortOrder = (last ?? 0) + 1;
    // A deleted option with the same name comes back instead of being added twice.
    if (existing) await tx.update(plannerOptions).set({ label: name, isActive: true, sortOrder }).where(mine(plannerOptions, eq(plannerOptions.id, existing.id)));
    else await tx.insert(plannerOptions).values({ userId, groupKey: group, label: name, sortOrder });
    return {};
  });
  if (!result.error) refresh();
  return result;
}

/** Records already saved keep the old text. */
export async function renameOption(id: number, label: string): Promise<ActionResult> {
  await requireUser();
  const name = cleanText(label, 40);
  if (!name) return { error: "Type a name first." };
  const result = await asUser(async ({ tx, mine }): Promise<ActionResult> => {
    const [option] = await tx.select().from(plannerOptions).where(mine(plannerOptions, eq(plannerOptions.id, cleanId(id))));
    if (!option) return {};
    const [clash] = await tx.select().from(plannerOptions).where(mine(plannerOptions, sameLabel(option.groupKey, name)));
    if (clash && clash.id !== option.id) {
      if (clash.isActive) return { error: `"${clash.label}" is already in this list.` };
      await tx.delete(plannerOptions).where(mine(plannerOptions, eq(plannerOptions.id, clash.id)));
    }
    await tx.update(plannerOptions).set({ label: name }).where(mine(plannerOptions, eq(plannerOptions.id, option.id)));
    return {};
  });
  if (!result.error) refresh();
  return result;
}

/** Soft delete: records already saved keep the text. */
export async function deleteOption(id: number): Promise<ActionResult> {
  await requireUser();
  const result = await asUser(async (scope): Promise<ActionResult> => {
    const { tx, mine } = scope;
    const [option] = await tx.select().from(plannerOptions).where(mine(plannerOptions, eq(plannerOptions.id, cleanId(id))));
    if (!option || !isOptionGroup(option.groupKey)) return {};
    if (OPTION_GROUPS[option.groupKey].required && (await getOptions(scope))[option.groupKey]?.length === 1) {
      return { error: "This list needs at least one option." };
    }
    await tx.update(plannerOptions).set({ isActive: false }).where(mine(plannerOptions, eq(plannerOptions.id, option.id)));
    return {};
  });
  if (!result.error) refresh();
  return result;
}

/* ---------- Welcome page ---------- */

export type FirstChoices = { name: string; year: number; word: string; currency: string; timeZone: string | null; habits: string[]; categories: string[] };

const isYear = (year: unknown): year is number => Number.isInteger(year) && (year as number) >= 2000 && (year as number) <= 2100;
const isCurrency = (currency: unknown): currency is string => typeof currency === "string" && Object.hasOwn(CURRENCIES, currency);
const chosenFrom = (offered: string[], chosen: unknown) => (Array.isArray(chosen) ? offered.filter((item) => chosen.includes(item)) : []);

/** Finishes the welcome page, once per account. Null skips it: everything then stays as the account started. */
export async function completeWelcome(choices: FirstChoices | null): Promise<ActionResult> {
  await requireUser();
  if (choices) {
    if (!isYear(choices.year) || !isCurrency(choices.currency) || (choices.timeZone !== null && !isTimeZone(choices.timeZone))) return { error: "Please check your choices." };
  }
  await asUser(async ({ tx, userId, mine }) => {
    const first = await tx.update(preferences).set({ onboardedAt: new Date() }).where(mine(preferences, isNull(preferences.onboardedAt))).returning({ userId: preferences.userId });
    if (first.length === 0 || !choices) return;
    const { year, currency, timeZone } = choices;
    const word = cleanText(choices.word, 30);
    await tx.insert(planningYears).values({ userId, year, word }).onConflictDoUpdate({ target: [planningYears.userId, planningYears.year], set: { word } });
    await tx.update(preferences).set({ displayName: cleanText(choices.name, 40), activeYear: year, currency, timeZone }).where(mine(preferences));

    const habitNames = chosenFrom(STARTER_HABITS, choices.habits);
    if (habitNames.length > 0) await tx.insert(habits).values(habitNames.map((name) => ({ userId, name })));

    const categories = chosenFrom(LIFE_CATEGORIES, choices.categories);
    const unwanted = DEFAULT_CATEGORIES.filter((label) => !categories.includes(label));
    if (unwanted.length > 0) await tx.delete(plannerOptions).where(mine(plannerOptions, eq(plannerOptions.groupKey, "goal_area"), inArray(plannerOptions.label, unwanted)));
    const added = categories.filter((label) => !DEFAULT_CATEGORIES.includes(label));
    if (added.length > 0) {
      const rows = added.map((label, i) => ({ userId, groupKey: "goal_area", label, sortOrder: DEFAULT_CATEGORIES.length + i + 1 }));
      await tx.insert(plannerOptions).values(rows).onConflictDoNothing();
    }
  });
  return {};
}

/* ---------- Preferences ---------- */

/** An empty name goes back to the one from the Google account. */
export async function setName(name: string) {
  await requireUser();
  await asUser(({ tx, mine }) => tx.update(preferences).set({ displayName: cleanText(name, 40) }).where(mine(preferences)));
  refresh();
}

const setPreference = (values: Partial<typeof preferences.$inferInsert>) => asUser(({ tx, mine }) => tx.update(preferences).set(values).where(mine(preferences)));

/** The page already shows the new theme, so nothing is reloaded. */
export async function setTheme(theme: "light" | "dark" | "auto") {
  await requireUser();
  if (!["light", "dark", "auto"].includes(theme)) throw new Error("Unknown theme");
  await setPreference({ theme });
}

export async function setCurrency(currency: string) {
  await requireUser();
  if (!isCurrency(currency)) throw new Error("Unknown currency");
  await setPreference({ currency });
  refresh();
}

/** Null follows the device. */
export async function setTimeZone(timeZone: string | null) {
  await requireUser();
  if (timeZone !== null && !isTimeZone(timeZone)) throw new Error("Unknown time zone");
  await setPreference({ timeZone });
  refresh();
}

export async function setShowCompleted(show: boolean) {
  await requireUser();
  await setPreference({ showCompleted: show === true });
  refresh();
}

/** Switches to a year, and starts it if it is new. Everything saved for other years stays. */
export async function setYear(year: number) {
  await requireUser();
  if (!isYear(year)) throw new Error("Unknown year");
  await asUser(async ({ tx, userId, mine }) => {
    await tx.insert(planningYears).values({ userId, year }).onConflictDoNothing();
    await tx.update(preferences).set({ activeYear: year }).where(mine(preferences));
  });
  refresh();
}

/* ---------- Yearly word ---------- */

export async function setWord(word: string) {
  await requireUser();
  const value = cleanText(word, 30);
  if (!value) return;
  await asUser(({ tx, mine, profile }) => tx.update(planningYears).set({ word: value }).where(mine(planningYears, eq(planningYears.year, profile.year))));
  refresh();
}
