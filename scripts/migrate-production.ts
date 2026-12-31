/** Shows what is pending on production. With --apply, applies it after a typed confirmation. */
import { sql } from "drizzle-orm";
import { readMigrationFiles } from "drizzle-orm/migrator";
import journal from "../drizzle/meta/_journal.json";
import { connect, migrationsFolder, seed, type Database } from "../db/connect";
import { DatabaseSafetyError, parseTarget, readLabel } from "../db/environment";
import { productionUrl } from "./production";
import { confirmTyped, fail } from "./prompt";

/** Which migrations are still to run. Stops if the database's history is not the start of this folder's. */
async function pendingMigrations(db: Database) {
  const files = readMigrationFiles({ migrationsFolder });
  const { rows: [{ exists }] } = (await db.execute(sql`select to_regclass('drizzle.__drizzle_migrations') is not null as exists`)) as unknown as { rows: { exists: boolean }[] };
  const applied = exists
    ? ((await db.execute(sql`select hash from drizzle.__drizzle_migrations order by created_at, id`)) as unknown as { rows: { hash: string }[] }).rows
    : [];
  if (applied.length > files.length || applied.some((row, i) => row.hash !== files[i].hash)) {
    throw new DatabaseSafetyError("The migrations recorded in this database do not match the ones in drizzle/. Stop and find out why.");
  }
  return journal.entries.slice(applied.length).map((entry) => entry.tag);
}

async function main() {
  const url = productionUrl();
  const target = parseTarget(url);
  const { db, migrate, close } = await connect(url, { environment: "production" });
  try {
    if ((await readLabel(db)) !== "production") {
      throw new DatabaseSafetyError('This database is not labelled as production. If it is, run "npm run db:label -- production" first.');
    }
    const pending = await pendingMigrations(db);
    console.log(`Host      ${target.host}\nDatabase  ${target.database}\nRole      ${target.user}\nPending   ${pending.join(", ") || "none"}`);
    if (pending.length === 0) return;
    if (!process.argv.includes("--apply")) return console.log("Nothing was changed. Add --apply to run these.");
    await confirmTyped("Have a backup that you have restored once. This changes PRODUCTION.", `migrate ${target.host}`);
    await migrate();
    const left = await pendingMigrations(db);
    if (left.length > 0) throw new Error(`Still pending: ${left.join(", ")}`);
    // A new, empty database gets the starter habits; an existing one is left as it is.
    if (pending.length === journal.entries.length) await seed(db);
    console.log("Done.");
  } finally {
    await close();
  }
}

main().catch(fail);
