import { sql } from "drizzle-orm";
import { bigint, boolean, date, index, integer, pgTable, primaryKey, serial, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const note = (name: string) => text(name).notNull().default("");
const day = (name: string) => date(name, { mode: "string" });

export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

export const tasks = pgTable("tasks", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  dueDate: day("due_date").notNull(),
  isPriority: boolean("is_priority").notNull().default(false),
  done: boolean("done").notNull().default(false),
  doneDate: day("done_date"),
  createdAt: createdAt(),
});

export const habits = pgTable("habits", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  createdAt: createdAt(),
});

export const habitLogs = pgTable(
  "habit_logs",
  {
    habitId: integer("habit_id").notNull().references(() => habits.id, { onDelete: "cascade" }),
    date: day("date").notNull(),
  },
  (t) => [primaryKey({ columns: [t.habitId, t.date] })],
);

/** One row per thing that earned points. The unique source stops double counting. */
export const pointEvents = pgTable("point_events", {
  source: text("source").primaryKey(),
  points: integer("points").notNull(),
  date: day("date").notNull(),
});

export const journal = pgTable("journal", {
  id: serial("id").primaryKey(),
  date: day("date").notNull(),
  title: text("title").notNull(),
  mood: note("mood"),
  body: note("body"),
  createdAt: createdAt(),
});

export const goals = pgTable("goals", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  area: note("area"),
  targetDate: day("target_date"),
  progress: integer("progress").notNull().default(0),
  notes: note("notes"),
  createdAt: createdAt(),
});

/** A goal with sub-tasks takes its progress from them; goals.progress is then ignored. */
export const goalSubtasks = pgTable(
  "goal_subtasks",
  {
    id: serial("id").primaryKey(),
    goalId: integer("goal_id").notNull().references(() => goals.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    isDone: boolean("is_done").notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index("goal_subtasks_goal_id_idx").on(t.goalId)],
);

/** Choices offered by the dropdowns. Records store the label as text, so changing these never changes them. */
export const plannerOptions = pgTable(
  "planner_options",
  {
    id: serial("id").primaryKey(),
    groupKey: text("group_key").notNull(),
    label: text("label").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    /** False once deleted in Settings. */
    isActive: boolean("is_active").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("planner_options_group_label_idx").on(t.groupKey, sql`lower(${t.label})`)],
);

export const content = pgTable("content", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  platform: note("platform"),
  status: text("status").notNull().default("Idea"),
  publishDate: day("publish_date"),
  notes: note("notes"),
  createdAt: createdAt(),
});

export const transactions = pgTable("transactions", {
  id: serial("id").primaryKey(),
  date: day("date").notNull(),
  kind: text("kind").notNull(),
  category: text("category").notNull(),
  /** Minor units (paise / cents) so sums stay exact. */
  amount: bigint("amount", { mode: "number" }).notNull(),
  notes: note("notes"),
  createdAt: createdAt(),
});

export const healthLogs = pgTable("health_logs", {
  id: serial("id").primaryKey(),
  date: day("date").notNull().unique(),
  weight: text("weight"),
  sleep: text("sleep"),
  water: integer("water"),
  steps: integer("steps"),
  notes: note("notes"),
});

export const reviews = pgTable("reviews", {
  id: serial("id").primaryKey(),
  month: text("month").notNull().unique(),
  rating: integer("rating"),
  wins: note("wins"),
  challenges: note("challenges"),
  lessons: note("lessons"),
  letGo: note("let_go"),
  nextFocus: note("next_focus"),
});

export const events = pgTable("events", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  date: day("date").notNull(),
  time: note("time"),
  notes: note("notes"),
});

export const monthPlans = pgTable("month_plans", {
  id: serial("id").primaryKey(),
  month: text("month").notNull().unique(),
  theme: text("theme").notNull(),
  intention: note("intention"),
});

export const visionItems = pgTable("vision_items", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  category: note("category"),
  imageUrl: note("image_url"),
  caption: note("caption"),
  createdAt: createdAt(),
});
