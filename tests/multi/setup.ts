import { is, sql, type SQL } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import { invites, users } from "@/db/auth-schema";
import { connect, type Database } from "@/db/connect";
import { connectMultiUser, openEmbedded, rolesSql } from "@/db/multi-user";
import * as planner from "@/db/planner-schema";

/** Set by tests/multi/server.sh. The addresses are fixed, so these tests cannot be pointed at a hosted database. */
export const onServer = process.env.MULTI_TEST_SERVER === "1";
const NUMBER = process.env.SERVER_NUMBER === "1" ? 1 : 0;
export const DIRECT = 55432 + NUMBER;
const POOLED = 56432 + NUMBER; // PgBouncer in transaction mode with 2 connections per role
export const address = (role: string, port = POOLED) => `postgres://${role}:test@127.0.0.1:${port}/planner`;

async function openLocalServer() {
  process.env.NON_PRODUCTION_DB_HOSTS = "127.0.0.1";
  delete process.env.PLANNER_TEST_DB;
  const { Pool } = await import("pg");
  const setup = new Pool({ connectionString: address("postgres", DIRECT), max: 1 });
  await setup.query(rolesSql());
  for (const role of ["migrator", "app", "auth", "maintenance"]) await setup.query(`alter role planner_${role} login password 'test'`);
  await setup.query("comment on database planner is 'planner-environment=development'");
  await setup.end();
  const migrator = await connect(address("planner_migrator", DIRECT), { environment: "development" });
  await migrator.migrate();
  return {
    migrate: migrator.migrate,
    admin: (await connect(address("postgres", DIRECT), { environment: "development" })).db,
    // Through the same function, checks and pooler as the app.
    ...(await connectMultiUser({ PLANNER_DATABASE_URL: address("planner_app"), AUTH_DATABASE_URL: address("planner_auth"), NON_PRODUCTION_DB_HOSTS: "127.0.0.1", PLANNER_DB_PIPELINE: process.env.PIPELINE })),
  };
}
async function openInMemory() {
  const { as, admin, migrate } = await openEmbedded("memory://");
  return { admin, migrate, planner: as("planner_app"), auth: as("planner_auth") };
}

/** `app` and `auth` have the restricted roles of the running app. `admin` prepares and inspects, and is never what is tested. */
export const { admin, migrate, planner: app, auth } = await (onServer ? openLocalServer() : openInMemory());

export const YEAR = 2027;
export const tablesIn = (schema: object) => (Object.values(schema) as unknown[]).filter((value): value is PgTable => is(value, PgTable));
/** Every planner table, including ones added later. */
export const tables = tablesIn(planner);

export const rows = async <T>(query: SQL, db: Pick<Database, "execute"> = admin) => ((await db.execute(query)) as unknown as { rows: T[] }).rows;
/** Everything that refers to a user goes with them, in one statement and without the triggers that protect the owner. */
export const empty = () => admin.execute(sql`truncate users, deleted_accounts, invites, verifications, rate_limits restart identity cascade`);
/** The PostgreSQL error code, which drizzle wraps. */
export const code = (run: Promise<unknown>) => run.then(() => "no error", (e: { code?: string; cause?: { code?: string } }) => e.cause?.code ?? e.code ?? String(e));

export const invite = (email: string, values: Partial<typeof invites.$inferInsert> = {}, db = auth) => db.insert(invites).values({ email, ...values });
export const signUp = async (email: string, values: Partial<typeof users.$inferInsert> = {}) =>
  (await auth.insert(users).values({ email, name: email, emailVerified: true, ...values }).returning({ id: users.id }))[0].id;
export async function addUser(email: string, role: "owner" | "member" = "member") {
  await invite(email, { role }, role === "owner" ? admin : auth);
  return signUp(email);
}

/** One row in every planner table. */
export async function fill(userId: string, db: Pick<Database, "insert"> = admin) {
  const [habit] = await db.insert(planner.habits).values({ userId, name: "Walk" }).returning();
  const [goal] = await db.insert(planner.goals).values({ userId, year: YEAR, title: "Goal" }).returning();
  const date = "2027-02-01";
  await db.insert(planner.tasks).values({ userId, title: "Task", dueDate: date, isPriority: true });
  await db.insert(planner.habitLogs).values({ userId, habitId: habit.id, date });
  await db.insert(planner.goalSubtasks).values({ userId, goalId: goal.id, title: "Step" });
  await db.insert(planner.pointEvents).values({ userId, source: "review:2027-02", points: 50, date });
  await db.insert(planner.journal).values({ userId, date, title: "Day" });
  await db.insert(planner.content).values({ userId, title: "Idea" });
  await db.insert(planner.transactions).values({ userId, date, kind: "Expense", category: "Food", amount: 100 });
  await db.insert(planner.healthLogs).values({ userId, date });
  await db.insert(planner.reviews).values({ userId, month: "2027-02" });
  await db.insert(planner.events).values({ userId, title: "Event", date });
  await db.insert(planner.monthPlans).values({ userId, month: "2027-02", theme: "Focus" });
  await db.insert(planner.visionItems).values({ userId, title: "Dream" });
  return { habit: habit.id, goal: goal.id };
}
