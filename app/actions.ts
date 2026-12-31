"use server";

import { and, eq, sql } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import type { Database } from "@/db/connect";
import { getOptions } from "@/db/options";
import * as schema from "@/db/schema";
import { requireAuth } from "@/lib/auth";
import { getToday } from "@/lib/config";
import { addDays, isDate } from "@/lib/dates";
import { POINTS } from "@/lib/game";
import { isOptionGroup, OPTION_GROUPS } from "@/lib/options";
import { parseField } from "@/lib/parse";
import { RESOURCES, type Field, type ResourceName } from "@/lib/resources";
import { createToken, DEVICE_COOKIE, DEVICE_MAX_AGE, safeEqual, SESSION_COOKIE, SESSION_MAX_AGE, verifyToken } from "@/lib/session";

export type ActionResult = { error?: string };

const refresh = () => revalidatePath("/", "layout");

function cleanId(id: unknown): number {
  if (!Number.isSafeInteger(id) || (id as number) < 1) throw new Error("Invalid id");
  return id as number;
}

function cleanText(value: unknown, max = 200): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

/* ---------- Auth ---------- */

async function countAttempt(key: string): Promise<number> {
  const db = await getDb();
  const [row] = await db
    .insert(schema.settings)
    .values({ key, value: "1" })
    .onConflictDoUpdate({ target: schema.settings.key, set: { value: sql`(${schema.settings.value}::int + 1)::text` } })
    .returning();
  return Number(row.value);
}

const digest = async (value: string) =>
  Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))).toString("hex");

export async function login(_previous: ActionResult, formData: FormData): Promise<ActionResult> {
  const password = process.env.APP_PASSWORD;
  if (!password || (process.env.AUTH_SECRET?.length ?? 0) < 16) {
    return { error: "Set APP_PASSWORD and AUTH_SECRET (16+ characters) in your environment first." };
  }

  // At most 5 tries per address, and 30 in total, every 15 minutes. A device that has signed in before is
  // not held to the total, so a stranger's guesses cannot lock the owner out.
  const head = await headers();
  const jar = await cookies();
  const db = await getDb();
  const ip = head.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  const window = Math.floor(Date.now() / (15 * 60_000));
  const ipKey = `login:${window}:${ip.slice(0, 64)}`;
  await db.delete(schema.settings).where(sql`${schema.settings.key} like 'login:%' and ${schema.settings.key} not like ${`login:${window}:%`}`);
  const known = await verifyToken(jar.get(DEVICE_COOKIE)?.value, "device");
  if ((await countAttempt(ipKey)) > 5 || (!known && (await countAttempt(`login:${window}:all`)) > 30)) {
    return { error: "Too many attempts. Try again in 15 minutes." };
  }

  const given = String(formData.get("password") ?? "");
  if (!safeEqual(await digest(given), await digest(password))) return { error: "That PIN is not right." };

  await db.delete(schema.settings).where(eq(schema.settings.key, ipKey));
  const options = { httpOnly: true, sameSite: "lax", secure: head.get("x-forwarded-proto")?.startsWith("https") ?? false, path: "/" } as const;
  jar.set(SESSION_COOKIE, await createToken(), { ...options, maxAge: SESSION_MAX_AGE });
  jar.set(DEVICE_COOKIE, await createToken("device"), { ...options, maxAge: DEVICE_MAX_AGE });
  redirect("/");
}

export async function logout() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/login");
}

/* ---------- Generic records (journal, goals, money, …) ---------- */

type AnyTable = PgTable & { id: PgColumn };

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
  await requireAuth();
  const { key, table, fields } = resourceFor(resource);

  const db = await getDb();
  // An edited record may keep a choice that was since renamed or deleted in Settings.
  let current: Record<string, unknown> = {};
  if (id !== null && fields.some((f) => f.group)) {
    [current = {}] = await db.select().from(table).where(eq(table.id, cleanId(id)));
  }
  const options = await getOptions();

  const values: Record<string, string | number | null> = {};
  try {
    for (const field of fields) {
      const choices = field.group && [...(options[field.group] ?? []), String(current[field.name] ?? "")];
      values[field.name] = parseField(choices ? { ...field, options: choices } : field, formData.get(field.name));
    }
  } catch (error) {
    return { error: (error as Error).message };
  }
  const today = await getToday();
  try {
    await db.transaction(async (tx) => {
      const unique = UNIQUE[key];
      if (id !== null) {
        await tx.update(table).set(values).where(eq(table.id, cleanId(id)));
      } else if (unique) {
        const filled = Object.fromEntries(Object.entries(values).filter(([, v]) => v !== "" && v !== null));
        const target = (table as unknown as Record<string, PgColumn>)[unique];
        await tx.insert(table).values(values).onConflictDoUpdate({ target, set: filled });
      } else {
        await tx.insert(table).values(values);
      }
      if (key === "reviews" && ["wins", "challenges", "lessons", "letGo", "nextFocus"].some((f) => values[f])) {
        await tx
          .insert(schema.pointEvents)
          .values({ source: `review:${values.month}`, points: POINTS.review, date: today })
          .onConflictDoNothing();
      }
    });
  } catch (error) {
    console.error(error);
    return { error: UNIQUE[key] ? `Could not save. Is there already a ${RESOURCES[key].noun} for that ${UNIQUE[key]}?` : "Could not save." };
  }
  refresh();
  return {};
}

export async function deleteRecord(resource: ResourceName, id: number) {
  await requireAuth();
  const { table } = resourceFor(resource);
  const db = await getDb();
  await db.delete(table).where(eq(table.id, cleanId(id)));
  refresh();
}

/* ---------- Tasks ---------- */

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

const openPriority = and(eq(schema.tasks.isPriority, true), eq(schema.tasks.done, false));

/** Held until the transaction ends, so two requests cannot both decide which task is the priority. */
const lockPriority = (tx: Tx) => tx.execute(sql`select pg_advisory_xact_lock(2027001)`);

export async function addTask(title: string, when: "today" | "tomorrow", priority = false) {
  await requireAuth();
  const name = cleanText(title);
  if (!name) return;
  const db = await getDb();
  const today = await getToday();
  const dueDate = when === "tomorrow" ? addDays(today, 1) : today;
  await db.transaction(async (tx) => {
    if (priority) {
      // Only one open priority at a time; the old one stays as a normal task.
      await lockPriority(tx);
      await tx.update(schema.tasks).set({ isPriority: false }).where(openPriority);
    }
    await tx.insert(schema.tasks).values({ title: name, dueDate, isPriority: priority });
  });
  refresh();
}

/** Asking for the state a task is already in changes nothing, so repeated requests are harmless. */
export async function toggleTask(id: number, done: boolean) {
  await requireAuth();
  const taskId = cleanId(id);
  const db = await getDb();
  const today = await getToday();
  const source = `task:${taskId}`;
  await db.transaction(async (tx) => {
    await lockPriority(tx);
    const [task] = await tx.select().from(schema.tasks).where(eq(schema.tasks.id, taskId)).for("update");
    if (!task || task.done === (done === true)) return;
    if (done === true) {
      await tx.update(schema.tasks).set({ done: true, doneDate: today }).where(eq(schema.tasks.id, taskId));
      await tx
        .insert(schema.pointEvents)
        .values({ source, points: task.isPriority ? POINTS.priority : POINTS.task, date: today })
        .onConflictDoNothing();
    } else {
      // A reopened priority steps back to a normal task if another one has taken its place.
      const [other] = task.isPriority ? await tx.select({ id: schema.tasks.id }).from(schema.tasks).where(openPriority).limit(1) : [];
      await tx
        .update(schema.tasks)
        .set({ done: false, doneDate: null, isPriority: task.isPriority && !other })
        .where(eq(schema.tasks.id, taskId));
      await tx.delete(schema.pointEvents).where(eq(schema.pointEvents.source, source));
    }
  });
  refresh();
}

export async function renameTask(id: number, title: string) {
  await requireAuth();
  const name = cleanText(title);
  if (!name) return;
  const db = await getDb();
  await db.update(schema.tasks).set({ title: name }).where(eq(schema.tasks.id, cleanId(id)));
  refresh();
}

/** Reschedules an open task. */
export async function moveTask(id: number, date: string) {
  await requireAuth();
  if (!isDate(date) || date < (await getToday())) throw new Error("Tasks can only move to today or later");
  const db = await getDb();
  await db.update(schema.tasks).set({ dueDate: date }).where(and(eq(schema.tasks.id, cleanId(id)), eq(schema.tasks.done, false)));
  refresh();
}

type DeletedTask = Pick<typeof schema.tasks.$inferSelect, "id" | "title" | "dueDate" | "isPriority" | "done" | "doneDate">;

/** Points already earned are kept. Returns the task so that the deletion can be undone. */
export async function deleteTask(id: number): Promise<DeletedTask | undefined> {
  await requireAuth();
  const db = await getDb();
  const { id: key, title, dueDate, isPriority, done, doneDate } = schema.tasks;
  const [task] = await db.delete(schema.tasks).where(eq(key, cleanId(id))).returning({ id: key, title, dueDate, isPriority, done, doneDate });
  refresh();
  return task;
}

/** Undoes `deleteTask`. The task keeps its id, because its points are filed under it. */
export async function restoreTask(task: DeletedTask) {
  await requireAuth();
  const id = cleanId(task.id);
  const title = cleanText(task.title);
  const done = task.done === true;
  if (!title || !isDate(task.dueDate) || (done && !isDate(task.doneDate))) throw new Error("Invalid task");
  const db = await getDb();
  await db.transaction(async (tx) => {
    await lockPriority(tx);
    // Only ids that were handed out before: a made-up one would collide with a future task.
    const [{ issued }] = await tx.select({ issued: sql<boolean>`(select last_value >= ${id} from tasks_id_seq)` }).from(sql`(select 1) as one`);
    if (!issued) throw new Error("Invalid task");
    const [other] = await tx.select({ id: schema.tasks.id }).from(schema.tasks).where(openPriority).limit(1);
    const isPriority = task.isPriority === true && (done || !other);
    await tx.insert(schema.tasks).values({ id, title, dueDate: task.dueDate, isPriority, done, doneDate: done ? task.doneDate : null }).onConflictDoNothing();
  });
  refresh();
}

/* ---------- Habits ---------- */

/** `date` is the day the page was showing: a tick just after midnight still counts for the day it was made on. */
export async function toggleHabit(id: number, done: boolean, date: string) {
  await requireAuth();
  const habitId = cleanId(id);
  const today = await getToday();
  if (date !== today && date !== addDays(today, -1)) throw new Error("Habits can only be changed for today or yesterday");
  const db = await getDb();
  const source = `habit:${habitId}:${date}`;
  await db.transaction(async (tx) => {
    if (done === true) {
      const [habit] = await tx.select({ id: schema.habits.id }).from(schema.habits).where(eq(schema.habits.id, habitId)).for("share");
      if (!habit) return; // deleted on another device
      await tx.insert(schema.habitLogs).values({ habitId, date }).onConflictDoNothing();
      await tx.insert(schema.pointEvents).values({ source, points: POINTS.habit, date }).onConflictDoNothing();
    } else {
      await tx.delete(schema.habitLogs).where(and(eq(schema.habitLogs.habitId, habitId), eq(schema.habitLogs.date, date)));
      await tx.delete(schema.pointEvents).where(eq(schema.pointEvents.source, source));
    }
  });
  refresh();
}

export async function saveHabit(id: number | null, name: string) {
  await requireAuth();
  const value = cleanText(name, 80);
  if (!value) return;
  const db = await getDb();
  if (id === null) await db.insert(schema.habits).values({ name: value });
  else await db.update(schema.habits).set({ name: value }).where(eq(schema.habits.id, cleanId(id)));
  refresh();
}

export async function deleteHabit(id: number) {
  await requireAuth();
  const db = await getDb();
  await db.delete(schema.habits).where(eq(schema.habits.id, cleanId(id)));
  refresh();
}

/* ---------- Goals and their sub-tasks ---------- */

/** Checks off a goal that has no sub-tasks. With sub-tasks, progress comes from them instead. */
export async function setGoalDone(id: number, done: boolean) {
  await requireAuth();
  const db = await getDb();
  await db.update(schema.goals).set({ progress: done === true ? 100 : 0 }).where(eq(schema.goals.id, cleanId(id)));
  refresh();
}

export async function addSubtask(goalId: number, title: string) {
  await requireAuth();
  const parent = cleanId(goalId);
  const name = cleanText(title);
  if (!name) return;
  const db = await getDb();
  await db.insert(schema.goalSubtasks).values({
    goalId: parent,
    title: name,
    sortOrder: sql`(select coalesce(max(${schema.goalSubtasks.sortOrder}), 0) + 1 from ${schema.goalSubtasks} where ${schema.goalSubtasks.goalId} = ${parent})`,
  });
  refresh();
}

export async function toggleSubtask(id: number, done: boolean) {
  await requireAuth();
  const subtaskId = cleanId(id);
  const db = await getDb();
  const date = await getToday();
  const source = `subtask:${subtaskId}`;
  await db.transaction(async (tx) => {
    const [subtask] = await tx
      .update(schema.goalSubtasks)
      .set({ isDone: done === true })
      .where(eq(schema.goalSubtasks.id, subtaskId))
      .returning();
    if (!subtask) return;
    if (subtask.isDone) {
      await tx.insert(schema.pointEvents).values({ source, points: POINTS.subtask, date }).onConflictDoNothing();
    } else {
      await tx.delete(schema.pointEvents).where(eq(schema.pointEvents.source, source));
    }
  });
  refresh();
}

export async function renameSubtask(id: number, title: string) {
  await requireAuth();
  const name = cleanText(title);
  if (!name) return;
  const db = await getDb();
  await db.update(schema.goalSubtasks).set({ title: name }).where(eq(schema.goalSubtasks.id, cleanId(id)));
  refresh();
}

/** Points already earned are kept, as with tasks. */
export async function deleteSubtask(id: number) {
  await requireAuth();
  const db = await getDb();
  await db.delete(schema.goalSubtasks).where(eq(schema.goalSubtasks.id, cleanId(id)));
  refresh();
}

/* ---------- Dropdown options (Settings) ---------- */

const sameLabel = (group: string, label: string) =>
  and(eq(schema.plannerOptions.groupKey, group), sql`lower(${schema.plannerOptions.label}) = lower(${label})`);

export async function addOption(group: string, label: string): Promise<ActionResult> {
  await requireAuth();
  if (!isOptionGroup(group)) throw new Error("Unknown list");
  const name = cleanText(label, 40);
  if (!name) return { error: "Type a name first." };
  const db = await getDb();
  const [existing] = await db.select().from(schema.plannerOptions).where(sameLabel(group, name));
  if (existing?.isActive) return { error: `"${existing.label}" is already in this list.` };

  const sortOrder = sql`(select coalesce(max(${schema.plannerOptions.sortOrder}), 0) + 1 from ${schema.plannerOptions} where ${schema.plannerOptions.groupKey} = ${group})`;
  // A deleted option with the same name comes back instead of being added twice.
  if (existing) await db.update(schema.plannerOptions).set({ label: name, isActive: true, sortOrder }).where(eq(schema.plannerOptions.id, existing.id));
  else await db.insert(schema.plannerOptions).values({ groupKey: group, label: name, sortOrder });
  refresh();
  return {};
}

/** Records already saved keep the old text. */
export async function renameOption(id: number, label: string): Promise<ActionResult> {
  await requireAuth();
  const name = cleanText(label, 40);
  if (!name) return { error: "Type a name first." };
  const db = await getDb();
  const [option] = await db.select().from(schema.plannerOptions).where(eq(schema.plannerOptions.id, cleanId(id)));
  if (!option) return {};
  const [clash] = await db.select().from(schema.plannerOptions).where(sameLabel(option.groupKey, name));
  if (clash && clash.id !== option.id) {
    if (clash.isActive) return { error: `"${clash.label}" is already in this list.` };
    await db.delete(schema.plannerOptions).where(eq(schema.plannerOptions.id, clash.id));
  }
  await db.update(schema.plannerOptions).set({ label: name }).where(eq(schema.plannerOptions.id, option.id));
  refresh();
  return {};
}

/** Soft delete: records already saved keep the text. */
export async function deleteOption(id: number): Promise<ActionResult> {
  await requireAuth();
  const db = await getDb();
  const [option] = await db.select().from(schema.plannerOptions).where(eq(schema.plannerOptions.id, cleanId(id)));
  if (!option || !isOptionGroup(option.groupKey)) return {};
  if (OPTION_GROUPS[option.groupKey].required && (await getOptions())[option.groupKey]?.length === 1) {
    return { error: "This list needs at least one option." };
  }
  await db.update(schema.plannerOptions).set({ isActive: false }).where(eq(schema.plannerOptions.id, option.id));
  refresh();
  return {};
}

/* ---------- Preferences ---------- */

/** An empty name goes back to the one from the environment. */
export async function setName(name: string) {
  await requireAuth();
  const value = cleanText(name, 40);
  const db = await getDb();
  if (!value) await db.delete(schema.settings).where(eq(schema.settings.key, "name"));
  else await db.insert(schema.settings).values({ key: "name", value }).onConflictDoUpdate({ target: schema.settings.key, set: { value } });
  refresh();
}

/* ---------- Yearly word ---------- */

export async function setWord(word: string) {
  await requireAuth();
  const value = cleanText(word, 30);
  if (!value) return;
  const db = await getDb();
  await db
    .insert(schema.settings)
    .values({ key: "word", value })
    .onConflictDoUpdate({ target: schema.settings.key, set: { value } });
  refresh();
}
