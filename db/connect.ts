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

/**
 * With DATABASE_URL: any Postgres (Neon, Supabase, local).
 * Without it: an embedded Postgres (PGlite) stored in .data/, migrated and seeded automatically.
 */
export async function connect(): Promise<{ db: Database; close: () => Promise<void>; migrate: () => Promise<void> }> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const { default: postgres } = await import("postgres");
    const { drizzle } = await import("drizzle-orm/postgres-js");
    const { migrate } = await import("drizzle-orm/postgres-js/migrator");
    // prepare: false is required by transaction poolers (Supabase / Neon pooled URLs).
    const client = postgres(url, { prepare: false, max: 3, onnotice: () => {} });
    const db = drizzle(client, { schema });
    return { db, close: () => client.end(), migrate: () => migrate(db, { migrationsFolder }) };
  }

  if (process.env.VERCEL) {
    throw new Error("DATABASE_URL is not set. Add a Neon or Supabase connection string in Vercel.");
  }
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  const dir = path.join(process.cwd(), ".data");
  mkdirSync(dir, { recursive: true });
  const client = new PGlite(path.join(dir, "pglite"));
  const db = drizzle(client, { schema });
  return { db, close: () => client.close(), migrate: () => migrate(db, { migrationsFolder }) };
}
