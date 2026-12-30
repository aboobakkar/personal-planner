/** Creates the tables and starter data. Safe to run repeatedly. Stop `npm run dev` first if using the embedded DB. */
import { loadEnvConfig } from "@next/env";
import { connect, seed } from "../db/connect";

async function main() {
  loadEnvConfig(process.cwd());
  if (process.argv.includes("--if-configured") && !process.env.DATABASE_URL) {
    console.log("DATABASE_URL not set; skipping database setup.");
    return;
  }
  const { db, migrate, close } = await connect();
  await migrate();
  await seed(db);
  await close();
  console.log(`Database ready (${process.env.DATABASE_URL ? "DATABASE_URL" : "embedded .data/pglite"}).`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
