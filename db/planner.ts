import "server-only";
import { cache } from "react";
import { and, DrizzleQueryError, eq, type SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { requireUser } from "@/lib/auth";
import { deviceTimeZone } from "@/lib/config";
import { isTimeZone, todayIn } from "@/lib/dates";
import { getConnections } from "./connections";
import { planningYears, preferences } from "./planner-schema";
import { setUpAccount } from "./starter";
import { withUser, type UserTx } from "./with-user";

export type Profile = {
  name: string;
  word: string;
  year: number;
  theme: "light" | "dark" | "auto";
  currency: string;
  showCompleted: boolean;
  /** As chosen in Settings. Null means the device's, and `zone` is the one in use. */
  timeZone: string | null;
  zone: string;
  today: string;
};

export type Scope = {
  tx: UserTx;
  /** For new rows. */
  userId: string;
  /** Every query uses it: only this user's rows, and only those that meet the other conditions too. */
  mine: (table: { userId: PgColumn }, ...conditions: (SQL | undefined)[]) => SQL | undefined;
  profile: Profile;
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
  const [{ planner }, device] = await Promise.all([getConnections(), deviceTimeZone()]);
  try {
    return await withUser(planner, user.id, async (tx) => {
      const mine: Scope["mine"] = (table, ...conditions) => and(eq(table.userId, user.id), ...conditions);
      const read = () =>
        tx
          .select({
            name: preferences.displayName, word: planningYears.word, year: preferences.activeYear, theme: preferences.theme,
            currency: preferences.currency, showCompleted: preferences.showCompleted, timeZone: preferences.timeZone,
          })
          .from(preferences)
          .innerJoin(planningYears, and(eq(planningYears.userId, preferences.userId), eq(planningYears.year, preferences.activeYear)))
          .where(mine(preferences));
      let [saved] = await read();
      if (!saved) {
        await setUpAccount(tx, user.id, { year: Number(todayIn(device).slice(0, 4)) });
        [saved] = await read();
      }
      const zone = isTimeZone(saved.timeZone) ? saved.timeZone : device;
      const profile = { ...saved, name: saved.name || user.name, word: saved.word || "Optimistic", zone, today: todayIn(zone) };
      return work({ tx, userId: user.id, mine, profile });
    });
  } catch (error) {
    throw withoutValues(error);
  }
}

/** The signed-in person's settings, for the frame around the pages. Pages take them from asUser(), together with their data. */
export const getProfile = cache(() => asUser(async ({ profile }) => profile));
