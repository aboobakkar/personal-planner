/** Creates the tables and starter data in a development or test database. Never production: see migrate-production.ts. */
import { loadEnvConfig } from "@next/env";
import { connect, seed } from "../db/connect";
import { DatabaseSafetyError, parseTarget } from "../db/environment";
import { fail } from "./prompt";

async function main() {
  loadEnvConfig(process.cwd(), true);
  if (process.env.VERCEL || process.env.CI) throw new DatabaseSafetyError("Builds do not change databases. Run this on your own machine.");
  const { DATABASE_URL, DATABASE_URL_UNPOOLED } = process.env;
  if (DATABASE_URL_UNPOOLED && !DATABASE_URL) {
    throw new DatabaseSafetyError("DATABASE_URL is empty but DATABASE_URL_UNPOOLED is not. Set both, or leave both empty for the embedded database.");
  }
  // Migrations need a direct connection, not the pooled one (Neon sets DATABASE_URL_UNPOOLED).
  const url = DATABASE_URL_UNPOOLED || DATABASE_URL;
  const { db, migrate, close } = await connect(url, { environment: "development" });
  await migrate();
  await seed(db);
  await close();
  console.log(`Database ready (${url ? parseTarget(url).host : "embedded .data/pglite"}).`);
}

main().catch(fail);
