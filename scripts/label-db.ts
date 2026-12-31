/** Labels a database with the environment it belongs to: `npm run db:label -- development` (or preview, or production). */
import { loadEnvConfig } from "@next/env";
import { connect } from "../db/connect";
import { DatabaseSafetyError, isEnvironment, parseTarget, readBranch, readLabel, writeLabel } from "../db/environment";
import { checkBranch, productionUrl } from "./production";
import { confirmTyped, fail } from "./prompt";

async function main() {
  const environment = process.argv[2];
  if (!isEnvironment(environment)) throw new DatabaseSafetyError("Say which: development, preview or production.");
  const production = environment === "production";
  const url = production ? productionUrl() : (loadEnvConfig(process.cwd(), true), process.env.MIGRATION_DATABASE_URL);
  if (!url) throw new DatabaseSafetyError("No hosted database is set. The embedded one needs no label.");
  const target = parseTarget(url);
  const { db, close } = await connect(url, { environment, skipLabel: true });
  try {
    const branch = production ? await checkBranch(db, target.host) : await readBranch(db);
    const current = await readLabel(db);
    console.log(`Host      ${target.host}\nBranch    ${branch ?? "not a Neon server"}\nDatabase  ${target.database}\nLabel     ${current ?? "none"} -> ${environment}`);
    if (current === environment) return console.log("Already labelled.");
    await confirmTyped(production ? "This is the PRODUCTION database." : "Make sure this is NOT the production database.", `${environment} ${target.host}`);
    try {
      await writeLabel(db, target.database, environment);
    } catch (error) {
      if ((error as { cause?: { code?: string } }).cause?.code !== "42501") throw error;
      throw new DatabaseSafetyError(`${target.user} may not label this database. Use the address of the role that owns the database, for this command only.`);
    }
    console.log("Labelled.");
  } finally {
    await close();
  }
}

main().catch(fail);
