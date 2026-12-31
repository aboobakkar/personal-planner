/**
 * Creates or updates the tables in a hosted development database, as the planner_migrator role. Never production: see
 * migrate-production.ts. The embedded database needs no command: it sets itself up.
 */
import { loadEnvConfig } from "@next/env";
import { connect } from "../db/connect";
import { DatabaseSafetyError, parseTarget } from "../db/environment";
import { fail } from "./prompt";

async function main() {
  loadEnvConfig(process.cwd(), true);
  if (process.env.VERCEL || process.env.CI) throw new DatabaseSafetyError("Builds do not change databases. Run this on your own machine.");
  const url = process.env.MIGRATION_DATABASE_URL;
  if (!url) throw new DatabaseSafetyError("MIGRATION_DATABASE_URL is not set. The embedded database needs no setup: npm run dev creates it.");
  const { migrate, close } = await connect(url, { environment: "development" });
  try {
    await migrate();
  } finally {
    await close();
  }
  console.log(`Database ready (${parseTarget(url).host}).`);
}

main().catch(fail);
