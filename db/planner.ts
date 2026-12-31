import "server-only";
import { and, DrizzleQueryError, eq, type SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { requireUser } from "@/lib/auth";
import { PLANNER_YEAR } from "@/lib/config";
import { getConnections } from "./connections";
import { planningYears, preferences } from "./planner-schema";
import { setUpAccount } from "./starter";
import { withUser, type UserTx } from "./with-user";

export type Scope = {
  tx: UserTx;
  /** For new rows. */
  userId: string;
  /** Every query uses it: only this user's rows, and only those that meet the other conditions too. */
  mine: (table: { userId: PgColumn }, ...conditions: (SQL | undefined)[]) => SQL | undefined;
  profile: { name: string; word: string; year: number };
};

/** Database messages and drizzle's own quote what people typed, and errors end up in the server's log. Only the code is kept. */
function withoutValues(error: unknown) {
  if (!(error instanceof DrizzleQueryError)) return error;
  return new Error(`Planner database error ${(error.cause as { code?: string } | undefined)?.code ?? "unknown"}`);
}

/**
 * The only way pages and actions reach planner data. The user comes from the session, never from the caller. Two locks keep people
 * apart: `mine` in every query, and row-level security, which holds even where `mine` was forgotten.
 *
 * It is one transaction: all of `work` is saved, or nothing.
 */
export async function asUser<T>(work: (scope: Scope) => Promise<T>): Promise<T> {
  const user = await requireUser();
  const { planner } = await getConnections();
  try {
    return await withUser(planner, user.id, async (tx) => {
      const mine: Scope["mine"] = (table, ...conditions) => and(eq(table.userId, user.id), ...conditions);
      const read = () =>
        tx
          .select({ name: preferences.displayName, word: planningYears.word, year: preferences.activeYear })
          .from(preferences)
          .innerJoin(planningYears, and(eq(planningYears.userId, preferences.userId), eq(planningYears.year, preferences.activeYear)))
          .where(mine(preferences));
      let [saved] = await read();
      if (!saved) {
        await setUpAccount(tx, user.id, { year: PLANNER_YEAR });
        [saved] = await read();
      }
      return work({ tx, userId: user.id, mine, profile: { name: saved.name || user.name, word: saved.word || "Optimistic", year: saved.year } });
    });
  } catch (error) {
    throw withoutValues(error);
  }
}
