import { mkdirSync } from "node:fs";
import path from "node:path";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { appEnvironment, checkAddress, checkLabel, DatabaseSafetyError, type Environment } from "./environment";
import * as schema from "./schema";

export type Database = PgDatabase<PgQueryResultHKT, typeof schema>;

export const DEFAULT_HABITS = ["30 min walking", "10 min reading", "Radio", "Learn something new"];

export const migrationsFolder = path.join(process.cwd(), "drizzle");
/** The multi-user schema, for new and empty databases only. Nothing but the tests uses it until the app is switched over. */
export const multiUserMigrations = path.join(process.cwd(), "drizzle-multi");

/** Inserts starter data once. Habits you delete later stay deleted. */
export async function seed(db: Database) {
  await db.transaction(async (tx) => {
    const first = await tx
      .insert(schema.settings)
      .values({ key: "seeded", value: "1" })
      .onConflictDoNothing()
      .returning();
    if (first.length === 0) return;
    await tx.insert(schema.habits).values(DEFAULT_HABITS.map((name) => ({ name })));
    await tx.insert(schema.settings).values({ key: "word", value: "Optimistic" }).onConflictDoNothing();
  });
}

/** Set only by the tests. It wins over every connection string, so a test run can never reach a hosted database. */
const testDir = () => process.env.PLANNER_TEST_DB;

/** The embedded database sets itself up. A hosted one is changed only by the commands in scripts/. */
export const isEmbedded = () => Boolean(testDir()) || !process.env.DATABASE_URL;

type Connection = { db: Database; close: () => Promise<void>; migrate: () => Promise<void> };
type Options = {
  environment?: Environment;
  /** Only for the command that writes the label. */
  skipLabel?: boolean;
  /** Which migrations `migrate` runs. */
  migrations?: string;
};

type ServerOptions = { environment: Environment; skipLabel?: boolean; max?: number; pipeline?: boolean; env?: Record<string, string | undefined> };

/** Opens a pool on a Postgres server, once both checks in environment.ts have passed. */
export async function openServer(url: string, { environment, skipLabel = false, max = 5, pipeline = false, env = process.env }: ServerOptions) {
  checkAddress(url, environment, env);
  const { Pool } = await import("pg");
  const { attachDatabasePool } = await import("@vercel/functions");
  const { drizzle } = await import("drizzle-orm/node-postgres");
  const pool = new Pool({
    // pg already treats "require" as "verify-full"; saying so avoids its deprecation warning.
    connectionString: url.replace("sslmode=require", "sslmode=verify-full"),
    enableChannelBinding: true,
    max,
    pipeline,
    idleTimeoutMillis: 5_000,
    // Leaves time for a suspended Neon compute to wake up.
    connectionTimeoutMillis: 15_000,
  });
  // An idle connection the server drops must not crash the process.
  pool.on("error", (error) => console.error("Database pool:", error.message));
  // Lets Vercel Fluid compute close idle connections before suspending the function.
  attachDatabasePool(pool);
  const db = drizzle(pool, { schema });
  try {
    if (!skipLabel) await checkLabel(db, environment);
  } catch (error) {
    await pool.end();
    throw error;
  }
  return { db, close: () => pool.end() };
}

/**
 * With a URL: any Postgres (Neon, Supabase, local) through node-postgres.
 * Without one: an embedded Postgres (PGlite) stored in .data/, migrated and seeded automatically.
 */
export async function connect(url = process.env.DATABASE_URL, { environment = appEnvironment(), skipLabel = false, migrations = migrationsFolder }: Options = {}): Promise<Connection> {
  if (testDir() && process.env.VERCEL) throw new DatabaseSafetyError("PLANNER_TEST_DB is only for tests. Remove it from Vercel.");
  if (url && !testDir()) {
    const { migrate } = await import("drizzle-orm/node-postgres/migrator");
    const { db, close } = await openServer(url, { environment, skipLabel });
    return { db, close, migrate: () => migrate(db, { migrationsFolder: migrations }) };
  }

  if (process.env.VERCEL) {
    throw new Error("DATABASE_URL is not set. Add a Neon or Supabase connection string in Vercel.");
  }
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  const dir = testDir() ?? path.join(process.cwd(), ".data", "pglite");
  if (dir !== "memory://") mkdirSync(path.dirname(dir), { recursive: true });
  const client = new PGlite(dir);
  const db = drizzle(client, { schema });
  return { db, close: () => client.close(), migrate: () => migrate(db, { migrationsFolder: migrations }) };
}
