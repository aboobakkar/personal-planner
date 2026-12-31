import "server-only";
import { asc, eq } from "drizzle-orm";
import type { OptionGroup, Options } from "@/lib/options";
import type { Scope } from "./planner";
import { plannerOptions } from "./planner-schema";

export const getOptionRows = ({ tx, mine }: Scope) =>
  tx
    .select({ id: plannerOptions.id, groupKey: plannerOptions.groupKey, label: plannerOptions.label })
    .from(plannerOptions)
    .where(mine(plannerOptions, eq(plannerOptions.isActive, true)))
    .orderBy(asc(plannerOptions.sortOrder), asc(plannerOptions.id));

export async function getOptions(scope: Scope): Promise<Options> {
  const options: Options = {};
  for (const row of await getOptionRows(scope)) (options[row.groupKey as OptionGroup] ??= []).push(row.label);
  return options;
}
