/** Creates the tables and starter data. Safe to run repeatedly. Stop `npm run dev` first if using the embedded DB. */
import { loadEnvConfig } from "@next/env";
import { connect, seed } from "../db/connect";

async function main() {
  loadEnvConfig(process.cwd());
  if (process.argv.includes("--if-configured") && !process.env.DATABASE_URL) {
    console.log("DATABASE_URL not set; skipping database setup.");
    return;
  }
  // Migrations need a direct connection, not the pooled one (Neon sets DATABASE_URL_UNPOOLED).
  const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  const { db, migrate, close } = await connect(url);
  await migrate();
  await seed(db);
  await close();
  console.log(`Database ready (${url ? new URL(url).hostname : "embedded .data/pglite"}).`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
