/** Shows what is pending on production. With --apply and a verified backup, applies it after a typed confirmation. */
import { readFileSync } from "node:fs";
import { sql } from "drizzle-orm";
import { readMigrationFiles } from "drizzle-orm/migrator";
import journal from "../drizzle-multi/meta/_journal.json";
import { connect, migrationsFolder, openServer, type Database } from "../db/connect";
import { DatabaseSafetyError, parseTarget, readLabel } from "../db/environment";
import { compareBackup, parseReceipt, receiptPath, sha256, takeInventory } from "./backup";
import { checkBranch, productionUrl } from "./production";
import { confirmTyped, fail } from "./prompt";

/** Which migrations are still to run. Stops if the database's history is not the start of this folder's. */
function pendingMigrations(applied: string[]) {
  const files = readMigrationFiles({ migrationsFolder });
  if (applied.length > files.length || applied.some((hash, i) => hash !== files[i].hash)) {
    throw new DatabaseSafetyError("The migrations recorded in this database do not match the ones in drizzle-multi/. Stop and find out why.");
  }
  return journal.entries.slice(applied.length).map((entry) => entry.tag);
}

/** Migrations need the role that owns the tables. Another role would fail halfway through the list. */
async function checkRole(db: Database) {
  const { rows } = (await db.execute(
    sql`select tablename as name from pg_tables where schemaname in ('public', 'drizzle') and tableowner <> current_user`,
  )) as unknown as { rows: { name: string }[] };
  if (rows.length > 0) throw new DatabaseSafetyError(`This role does not own: ${rows.map((row) => row.name).join(", ")}. Use the migration role.`);
}

/** Row-level security hides every planner row from the migration role, so the rows are counted by the role that makes backups. */
async function countAsBackupRole(target: ReturnType<typeof parseTarget>) {
  const url = process.env.PRODUCTION_BACKUP_URL;
  if (!url) throw new DatabaseSafetyError("Set PRODUCTION_BACKUP_URL to the direct address of planner_maintenance, the role that makes backups.");
  const backup = parseTarget(url, "PRODUCTION_BACKUP_URL");
  if (backup.server !== target.server || backup.port !== target.port || backup.database !== target.database) {
    throw new DatabaseSafetyError("PRODUCTION_BACKUP_URL and PRODUCTION_MIGRATION_URL lead to different databases.");
  }
  const { db, close } = await openServer(url, { environment: "production", max: 1 });
  try {
    const { rows } = (await db.execute(sql`select 1 from pg_roles where rolname = current_user and (rolbypassrls or rolsuper)`)) as unknown as { rows: unknown[] };
    if (rows.length === 0) throw new DatabaseSafetyError("The role of PRODUCTION_BACKUP_URL cannot see every row. Use planner_maintenance.");
    return await takeInventory(db);
  } finally {
    await close();
  }
}

async function checkBackup(empty: boolean, target: ReturnType<typeof parseTarget>) {
  if (empty) return "not needed, the database is empty";
  const live = await countAsBackupRole(target);
  const i = process.argv.indexOf("--backup");
  const dump = i > 0 ? process.argv[i + 1] : undefined;
  if (!dump) throw new DatabaseSafetyError('Add --backup <file>, a dump checked with "npm run db:verify-backup".');
  let receipt;
  try {
    receipt = parseReceipt(readFileSync(receiptPath(dump), "utf8"));
  } catch {
    throw new DatabaseSafetyError('This dump has not been verified. Run "npm run db:verify-backup" on it first.');
  }
  const differences = compareBackup(receipt, await sha256(dump), live);
  return [`made ${receipt.dumpedAt}, restored successfully`, ...differences.map((line) => `  changed since: ${line}`)].join("\n");
}

async function main() {
  const url = productionUrl();
  const target = parseTarget(url);
  const { db, migrate, close } = await connect(url, { environment: "production" });
  try {
    const branch = await checkBranch(db, target.host);
    if ((await readLabel(db)) !== "production") {
      throw new DatabaseSafetyError('This database is not labelled as production. If it is, run "npm run db:label -- production" first.');
    }
    await checkRole(db);
    const live = await takeInventory(db);
    const pending = pendingMigrations(live.migrations);
    console.log(`Host      ${target.host}\nBranch    ${branch ?? "not a Neon server"}\nDatabase  ${target.database}\nRole      ${target.user}\nPending   ${pending.join(", ") || "none"}`);
    if (pending.length === 0) return;
    if (!process.argv.includes("--apply")) return console.log("Nothing was changed. Add --apply --backup <file> to run these.");
    console.log(`Backup    ${await checkBackup(Object.keys(live.counts).length === 0, target)}`);
    await confirmTyped("This changes PRODUCTION.", `migrate ${branch ?? target.host} ${target.database}`);
    try {
      await migrate();
    } catch {
      // The driver's message can quote rows.
      const left = pendingMigrations((await takeInventory(db)).migrations);
      throw new Error(`FAILED. Still pending: ${left.join(", ") || "none"}. All migrations of one run succeed or fail together.`);
    }
    const left = pendingMigrations((await takeInventory(db)).migrations);
    if (left.length > 0) throw new Error(`FAILED. Still pending: ${left.join(", ")}`);
    console.log(`Succeeded: ${pending.join(", ")}.`);
  } finally {
    await close();
  }
}

main().catch(fail);
