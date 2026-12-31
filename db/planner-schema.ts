import { sql } from "drizzle-orm";
import { bigint, boolean, check, date, foreignKey, index, integer, pgTable, primaryKey, serial, text, timestamp, unique, uniqueIndex, uuid, type AnyPgColumn } from "drizzle-orm/pg-core";
import { users } from "./auth-schema";

/**
 * Planner tables for the multi-user app. They take the place of schema.ts once the queries are converted.
 *
 * Every table has a user_id, every unique rule starts with it, and a child refers to its parent by user and id together, so
 * that it cannot belong to someone else's parent. tests/multi/schema.test.ts checks this for every table in this file.
 */
const userId = () => uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" });
const time = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => time("created_at").notNull().defaultNow();
const note = (name: string) => text(name).notNull().default("");
const day = (name: string) => date(name, { mode: "string" });
const month = () => text("month").notNull();
const isMonth = (name: string, column: AnyPgColumn) => check(name, sql`${column} ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'`);

/** The years a person plans, each with its own word. */
export const planningYears = pgTable(
  "planning_years",
  { userId: userId(), year: integer("year").notNull(), word: note("word") },
  (t) => [primaryKey({ columns: [t.userId, t.year] }), check("planning_years_year", sql`${t.year} between 2000 and 2100`)],
);

export const preferences = pgTable(
  "preferences",
  {
    userId: userId().primaryKey(),
    displayName: note("display_name"),
    theme: text("theme", { enum: ["light", "dark", "auto"] }).notNull().default("auto"),
    currency: text("currency").notNull().default("INR"),
    /** Empty: use the time zone of the device. */
    timeZone: text("time_zone"),
    activeYear: integer("active_year").notNull(),
    showCompleted: boolean("show_completed").notNull().default(true),
    onboardedAt: time("onboarded_at"),
  },
  (t) => [
    foreignKey({ name: "preferences_active_year", columns: [t.userId, t.activeYear], foreignColumns: [planningYears.userId, planningYears.year] }),
    check("preferences_theme", sql`${t.theme} in ('light', 'dark', 'auto')`),
    check("preferences_currency", sql`${t.currency} ~ '^[A-Z]{3}$'`),
  ],
);

export const tasks = pgTable(
  "tasks",
  {
    id: serial("id").primaryKey(),
    userId: userId(),
    title: text("title").notNull(),
    dueDate: day("due_date").notNull(),
    isPriority: boolean("is_priority").notNull().default(false),
    done: boolean("done").notNull().default(false),
    doneDate: day("done_date"),
    /** Deleted, but can still be brought back. */
    deletedAt: time("deleted_at"),
    createdAt: createdAt(),
  },
  (t) => [
    index("tasks_user_due").on(t.userId, t.dueDate),
    index("tasks_user_done").on(t.userId, t.doneDate),
    uniqueIndex("tasks_one_open_priority").on(t.userId).where(sql`${t.isPriority} and not ${t.done} and ${t.deletedAt} is null`),
  ],
);

export const habits = pgTable(
  "habits",
  { id: serial("id").primaryKey(), userId: userId(), name: text("name").notNull(), createdAt: createdAt() },
  (t) => [unique("habits_user_id").on(t.userId, t.id)],
);

export const habitLogs = pgTable(
  "habit_logs",
  { userId: userId(), habitId: integer("habit_id").notNull(), date: day("date").notNull() },
  (t) => [
    primaryKey({ columns: [t.userId, t.date, t.habitId] }),
    foreignKey({ name: "habit_logs_habit", columns: [t.userId, t.habitId], foreignColumns: [habits.userId, habits.id] }).onDelete("cascade"),
  ],
);

/** One row per thing that earned points. The unique source stops double counting. */
export const pointEvents = pgTable(
  "point_events",
  { userId: userId(), source: text("source").notNull(), points: integer("points").notNull(), date: day("date").notNull() },
  (t) => [primaryKey({ columns: [t.userId, t.source] }), index("point_events_user_date").on(t.userId, t.date)],
);

export const journal = pgTable(
  "journal",
  { id: serial("id").primaryKey(), userId: userId(), date: day("date").notNull(), title: text("title").notNull(), mood: note("mood"), body: note("body"), createdAt: createdAt() },
  (t) => [index("journal_user_date").on(t.userId, t.date)],
);

export const goals = pgTable(
  "goals",
  {
    id: serial("id").primaryKey(),
    userId: userId(),
    year: integer("year").notNull(),
    title: text("title").notNull(),
    area: note("area"),
    targetDate: day("target_date"),
    progress: integer("progress").notNull().default(0),
    notes: note("notes"),
    createdAt: createdAt(),
  },
  (t) => [
    unique("goals_user_id").on(t.userId, t.id),
    // A year that still has goals cannot be removed.
    foreignKey({ name: "goals_planning_year", columns: [t.userId, t.year], foreignColumns: [planningYears.userId, planningYears.year] }),
    index("goals_user_year").on(t.userId, t.year),
  ],
);

/** A goal with sub-tasks takes its progress from them; goals.progress is then ignored. */
export const goalSubtasks = pgTable(
  "goal_subtasks",
  {
    id: serial("id").primaryKey(),
    userId: userId(),
    goalId: integer("goal_id").notNull(),
    title: text("title").notNull(),
    isDone: boolean("is_done").notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    index("goal_subtasks_user_goal").on(t.userId, t.goalId),
    foreignKey({ name: "goal_subtasks_goal", columns: [t.userId, t.goalId], foreignColumns: [goals.userId, goals.id] }).onDelete("cascade"),
  ],
);

/** Choices offered by the dropdowns. Records store the label as text, so changing these never changes them. */
export const plannerOptions = pgTable(
  "planner_options",
  {
    id: serial("id").primaryKey(),
    userId: userId(),
    groupKey: text("group_key").notNull(),
    label: text("label").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    /** False once deleted in Settings. */
    isActive: boolean("is_active").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("planner_options_user_group_label").on(t.userId, t.groupKey, sql`lower(${t.label})`)],
);

export const content = pgTable(
  "content",
  {
    id: serial("id").primaryKey(),
    userId: userId(),
    title: text("title").notNull(),
    platform: note("platform"),
    status: text("status").notNull().default("Idea"),
    publishDate: day("publish_date"),
    notes: note("notes"),
    createdAt: createdAt(),
  },
  (t) => [index("content_user").on(t.userId)],
);

export const transactions = pgTable(
  "transactions",
  {
    id: serial("id").primaryKey(),
    userId: userId(),
    date: day("date").notNull(),
    kind: text("kind").notNull(),
    category: text("category").notNull(),
    /** Minor units (paise / cents) so sums stay exact. */
    amount: bigint("amount", { mode: "number" }).notNull(),
    notes: note("notes"),
    createdAt: createdAt(),
  },
  (t) => [index("transactions_user_date").on(t.userId, t.date)],
);

export const healthLogs = pgTable(
  "health_logs",
  {
    id: serial("id").primaryKey(),
    userId: userId(),
    date: day("date").notNull(),
    weight: text("weight"),
    sleep: text("sleep"),
    water: integer("water"),
    steps: integer("steps"),
    notes: note("notes"),
  },
  (t) => [unique("health_logs_user_date").on(t.userId, t.date)],
);

export const reviews = pgTable(
  "reviews",
  {
    id: serial("id").primaryKey(),
    userId: userId(),
    month: month(),
    rating: integer("rating"),
    wins: note("wins"),
    challenges: note("challenges"),
    lessons: note("lessons"),
    letGo: note("let_go"),
    nextFocus: note("next_focus"),
  },
  (t) => [unique("reviews_user_month").on(t.userId, t.month), isMonth("reviews_month", t.month)],
);

export const events = pgTable(
  "events",
  { id: serial("id").primaryKey(), userId: userId(), title: text("title").notNull(), date: day("date").notNull(), time: note("time"), notes: note("notes") },
  (t) => [index("events_user_date").on(t.userId, t.date)],
);

export const monthPlans = pgTable(
  "month_plans",
  { id: serial("id").primaryKey(), userId: userId(), month: month(), theme: text("theme").notNull(), intention: note("intention") },
  (t) => [unique("month_plans_user_month").on(t.userId, t.month), isMonth("month_plans_month", t.month)],
);

export const visionItems = pgTable(
  "vision_items",
  { id: serial("id").primaryKey(), userId: userId(), title: text("title").notNull(), category: note("category"), imageUrl: note("image_url"), caption: note("caption"), createdAt: createdAt() },
  (t) => [index("vision_items_user").on(t.userId)],
);
