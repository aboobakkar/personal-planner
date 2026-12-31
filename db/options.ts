import "server-only";
import { asc, eq } from "drizzle-orm";
import type { OptionGroup, Options } from "@/lib/options";
import { getDb } from ".";
import { plannerOptions } from "./schema";

export async function getOptionRows() {
  const db = await getDb();
  return db.select().from(plannerOptions).where(eq(plannerOptions.isActive, true)).orderBy(asc(plannerOptions.sortOrder), asc(plannerOptions.id));
}

export async function getOptions(): Promise<Options> {
  const options: Options = {};
  for (const row of await getOptionRows()) (options[row.groupKey as OptionGroup] ??= []).push(row.label);
  return options;
}
