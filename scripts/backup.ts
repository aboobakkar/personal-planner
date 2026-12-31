import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { sql } from "drizzle-orm";
import type { Database } from "../db/connect";
import { DatabaseSafetyError } from "../db/environment";

/** What a database holds, without any of its content: rows per table and the migrations it has had. */
export async function takeInventory(db: Database) {
  const all = async <T>(query: ReturnType<typeof sql>) => ((await db.execute(query)) as unknown as { rows: T[] }).rows;
  const tables = await all<{ name: string }>(sql`select tablename as name from pg_tables where schemaname = 'public' order by 1`);
  const counts: Record<string, number> = {};
  for (const { name } of tables) {
    const [row] = await all<{ n: number }>(sql`select count(*)::int as n from ${sql.identifier("public")}.${sql.identifier(name)}`);
    counts[name] = row.n;
  }
  const [{ exists }] = await all<{ exists: boolean }>(sql`select to_regclass('drizzle.__drizzle_migrations') is not null as exists`);
  const migrations = exists ? (await all<{ hash: string }>(sql`select hash from drizzle.__drizzle_migrations order by created_at, id`)).map((row) => row.hash) : [];
  return { counts, migrations };
}
export type Inventory = Awaited<ReturnType<typeof takeInventory>>;

/** Written next to a dump once it has been restored successfully. */
export type Receipt = Inventory & {
  sha256: string;
  /** When the dump was made, as recorded inside it. */
  dumpedAt: string;
};

/** Reads the note back. Anything unexpected in it means "not verified". */
export function parseReceipt(text: string): Receipt {
  const value = JSON.parse(text) as Partial<Receipt> | null;
  const valid =
    typeof value?.sha256 === "string" &&
    typeof value.dumpedAt === "string" &&
    !Number.isNaN(Date.parse(value.dumpedAt)) &&
    Array.isArray(value.migrations) &&
    typeof value.counts === "object" &&
    value.counts !== null &&
    Object.values(value.counts).every((n) => Number.isInteger(n));
  if (!valid) throw new Error("Not a receipt.");
  return value as Receipt;
}
export const receiptPath = (dump: string) => `${dump}.verified.json`;

export async function sha256(file: string) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk as Buffer);
  return hash.digest("hex");
}

const MAX_AGE_HOURS = 24;

/** Stops unless this dump could bring the live database back. Returns differences in row counts for a person to judge. */
export function compareBackup(receipt: Receipt, dumpHash: string, live: Inventory, now = Date.now()) {
  if (receipt.sha256 !== dumpHash) throw new DatabaseSafetyError("The dump has changed since it was verified. Verify it again.");
  const age = now - Date.parse(receipt.dumpedAt);
  if (age > MAX_AGE_HOURS * 3_600_000 || age < -3_600_000) throw new DatabaseSafetyError(`The dump must be less than ${MAX_AGE_HOURS} hours old. Make a new one.`);
  if (receipt.migrations.join() !== live.migrations.join()) throw new DatabaseSafetyError("The dump has a different migration history from this database.");
  const missing = Object.keys(live.counts).filter((t) => receipt.counts[t] === undefined || (receipt.counts[t] === 0 && live.counts[t] > 0));
  if (missing.length > 0) throw new DatabaseSafetyError(`The dump holds nothing for: ${missing.join(", ")}.`);
  return Object.keys(live.counts)
    .filter((t) => receipt.counts[t] !== live.counts[t])
    .map((t) => `${t}: ${receipt.counts[t]} in the dump, ${live.counts[t]} now`);
}
