import "server-only";
import { connection } from "next/server";
import { requirePlanner } from "@/lib/auth";
import { connect, isEmbedded, seed, type Database } from "./connect";

const cache = globalThis as unknown as { plannerDb?: Promise<Database> };

/**
 * The single-user planner data, which is not separated by user. Step 6 of the multi-user plan replaces it with withUser().
 * The check is here because every planner page and action comes through this function, also when Next.js renders a page without
 * its layout.
 */
export async function getDb(): Promise<Database> {
  // Request time only: stops `next build` from opening the database while prerendering.
  await connection();
  await requirePlanner();
  cache.plannerDb ??= (async () => {
    const { db, migrate } = await connect();
    // The embedded database sets itself up; a hosted one is never changed by the app.
    if (isEmbedded()) {
      await migrate();
      await seed(db);
    }
    return db;
  })().catch((error) => {
    cache.plannerDb = undefined;
    throw error;
  });
  return cache.plannerDb;
}
