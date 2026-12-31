import { sql } from "drizzle-orm";
import { afterAll, beforeEach, expect, it } from "vitest";
import { openEmbedded } from "@/db/multi-user";
import { checkLabel, readLabel, writeLabel } from "@/db/environment";

const { admin: db } = await openEmbedded("memory://");
// Embedded or a local server: the name differs, and a server needs its label back afterwards.
const { rows } = (await db.execute(sql`select current_database() as name`)) as unknown as { rows: { name: string }[] };
const name = rows[0].name;
const comment = (text: string | null) => db.execute(sql`comment on database ${sql.identifier(name)} is ${sql.raw(text === null ? "null" : `'${text}'`)}`);
beforeEach(() => comment(null));
afterAll(async () => {
  await comment(null);
  await writeLabel(db, name, "development");
});

it("treats an unlabelled database as production", async () => {
  await expect(checkLabel(db, "development")).rejects.toThrow("treated as production");
  await expect(checkLabel(db, "preview")).rejects.toThrow("treated as production");
  await expect(checkLabel(db, "production")).resolves.toBeUndefined();
});

it("accepts only the matching environment", async () => {
  await writeLabel(db, name, "development");
  expect(await readLabel(db)).toBe("development");
  await expect(checkLabel(db, "development")).resolves.toBeUndefined();
  await expect(checkLabel(db, "preview")).rejects.toThrow("labelled");
  await expect(checkLabel(db, "production")).rejects.toThrow("labelled");
  await writeLabel(db, name, "production");
  await expect(checkLabel(db, "development")).rejects.toThrow('labelled "production"');
});

it("leaves someone else's comment alone and distrusts unknown labels", async () => {
  await comment("Payroll");
  await expect(writeLabel(db, name, "development")).rejects.toThrow("already has a comment");
  await expect(checkLabel(db, "development")).rejects.toThrow("treated as production");
  await comment("planner-environment=dev");
  await expect(checkLabel(db, "production")).rejects.toThrow("Unknown");
});

it("does not trust a label copied from another Neon branch", async () => {
  await db.transaction(async (tx) => {
    const branch = (id: string) => tx.execute(sql`select set_config('neon.branch_id', ${id}, true)`);
    await branch("br-live-1");
    await writeLabel(tx, name, "development");
    expect(await readLabel(tx)).toBe("development");
    await branch("br-copy-2");
    expect(await readLabel(tx)).toBeUndefined();
    await expect(checkLabel(tx, "development")).rejects.toThrow("treated as production");
  });
});
