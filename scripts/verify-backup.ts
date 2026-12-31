/**
 * Proves that a dump can be restored, by restoring it into an empty local database:
 * RESTORE_CHECK_URL=postgres://...@localhost/empty npm run db:verify-backup -- file.dump
 */
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { DatabaseSafetyError, parseTarget } from "../db/environment";
import { rolesSql } from "../db/multi-user";
import { receiptPath, sha256, takeInventory, type Receipt } from "./backup";
import { fail } from "./prompt";

function pgRestore(args: string[], env: Record<string, string> = {}) {
  const result = spawnSync("pg_restore", args, { env: { ...process.env, ...env }, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (result.error) throw new DatabaseSafetyError("pg_restore is not installed. Install the PostgreSQL client tools.");
  // Its messages can quote rows, so they are not repeated here.
  if (result.status !== 0) throw new DatabaseSafetyError("pg_restore could not read or restore this dump. Its version must not be older than the server that was dumped.");
  return result.stdout;
}

async function main() {
  const dump = process.argv[2];
  const url = process.env.RESTORE_CHECK_URL;
  if (!dump || !url) throw new DatabaseSafetyError("Give the dump file, and set RESTORE_CHECK_URL to an empty local database.");
  const target = parseTarget(url, "RESTORE_CHECK_URL");
  if (!["localhost", "127.0.0.1", "[::1]"].includes(target.host)) throw new DatabaseSafetyError("RESTORE_CHECK_URL must be on this computer.");

  // pg_dump records its computer's local time without a zone, so dump and verify on the same computer.
  const made = pgRestore(["--list", dump]).match(/Archive created at (\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d)/);
  if (!made) throw new DatabaseSafetyError("Cannot tell when this dump was made. Use pg_dump --format=custom.");

  const pool = new Pool({ connectionString: url, max: 1 });
  try {
    const db = drizzle(pool);
    const before = await takeInventory(db);
    if (Object.keys(before.counts).length > 0 || before.migrations.length > 0) throw new DatabaseSafetyError("The database at RESTORE_CHECK_URL is not empty.");
    await pool.query(rolesSql()); // the dump's access rules name these roles
    const password = decodeURIComponent(new URL(url).password);
    pgRestore(["--no-owner", "--no-privileges", "--exit-on-error", "--single-transaction", "--host", target.host.replace(/[[\]]/g, ""), "--port", target.port, "--username", target.user, "--dbname", target.database, dump], { PGPASSWORD: password });
    const inventory = await takeInventory(db);
    if (Object.keys(inventory.counts).length === 0) throw new DatabaseSafetyError("The dump holds no tables.");
    const receipt: Receipt = { sha256: await sha256(dump), dumpedAt: new Date(`${made[1]}T${made[2]}`).toISOString(), ...inventory };
    writeFileSync(receiptPath(dump), JSON.stringify(receipt, null, 2), { mode: 0o600 });
    console.log(`Restored. Dump made ${receipt.dumpedAt}, ${inventory.migrations.length} migrations.`);
    for (const [table, count] of Object.entries(inventory.counts)) console.log(`  ${table}: ${count}`);
    console.log("The local copy holds private data. Drop that database when you have finished checking it.");
  } finally {
    await pool.end();
  }
}

main().catch(fail);
