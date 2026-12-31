import { mkdirSync } from "node:fs";
import path from "node:path";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "./schema";

export type Database = PgDatabase<PgQueryResultHKT, typeof schema>;

export const DEFAULT_HABITS = ["30 min walking", "10 min reading", "Radio", "Learn something new"];

const migrationsFolder = path.join(process.cwd(), "drizzle");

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

/** A hosted database is set up with `npm run db:setup`; the embedded one sets itself up. */
export const isEmbedded = () => Boolean(testDir()) || !process.env.DATABASE_URL;

/**
 * With a URL: any Postgres (Neon, Supabase, local) through node-postgres.
 * Without one: an embedded Postgres (PGlite) stored in .data/, migrated and seeded automatically.
 */
export async function connect(
  url = process.env.DATABASE_URL,
): Promise<{ db: Database; close: () => Promise<void>; migrate: () => Promise<void> }> {
  if (url && !testDir()) {
    const { Pool } = await import("pg");
    const { attachDatabasePool } = await import("@vercel/functions");
    const { drizzle } = await import("drizzle-orm/node-postgres");
    const { migrate } = await import("drizzle-orm/node-postgres/migrator");
    const pool = new Pool({
      // pg already treats "require" as "verify-full"; saying so avoids its deprecation warning.
      connectionString: url.replace("sslmode=require", "sslmode=verify-full"),
      enableChannelBinding: true,
      max: 5,
      idleTimeoutMillis: 5_000,
      // Leaves time for a suspended Neon compute to wake up.
      connectionTimeoutMillis: 15_000,
    });
    // An idle connection the server drops must not crash the process.
    pool.on("error", (error) => console.error("Database pool:", error.message));
    // Lets Vercel Fluid compute close idle connections before suspending the function.
    attachDatabasePool(pool);
    const db = drizzle(pool, { schema });
    return { db, close: () => pool.end(), migrate: () => migrate(db, { migrationsFolder }) };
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
  return { db, close: () => client.close(), migrate: () => migrate(db, { migrationsFolder }) };
}
