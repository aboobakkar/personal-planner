import path from "node:path";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { checkAddress, checkLabel, type Environment } from "./environment";

export type Database = PgDatabase<PgQueryResultHKT>;

export const migrationsFolder = path.join(process.cwd(), "drizzle-multi");

type ServerOptions = {
  environment: Environment;
  /** Only for the command that writes the label. */
  skipLabel?: boolean;
  max?: number;
  pipeline?: boolean;
  env?: Record<string, string | undefined>;
};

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
  const db = drizzle(pool);
  try {
    if (!skipLabel) await checkLabel(db, environment);
  } catch (error) {
    await pool.end();
    throw error;
  }
  return { db, close: () => pool.end() };
}

/** For the commands in scripts/, which change tables. The app itself never does: see multi-user.ts. */
export async function connect(url: string, options: Pick<ServerOptions, "environment" | "skipLabel">) {
  const { migrate } = await import("drizzle-orm/node-postgres/migrator");
  const { db, close } = await openServer(url, options);
  return { db, close, migrate: () => migrate(db, { migrationsFolder }) };
}
