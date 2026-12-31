import "server-only";
import { connection } from "next/server";
import { connect, isEmbedded, seed, type Database } from "./connect";

const cache = globalThis as unknown as { plannerDb?: Promise<Database> };

export async function getDb(): Promise<Database> {
  // Request time only: stops `next build` from opening the database while prerendering.
  await connection();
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
