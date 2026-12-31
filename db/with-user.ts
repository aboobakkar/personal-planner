import { AsyncLocalStorage } from "node:async_hooks";
import { sql } from "drizzle-orm";
import type { Database } from "./connect";

export type UserTx = Parameters<Parameters<Database["transaction"]>[0]>[0];

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const active = new AsyncLocalStorage<true>();

/**
 * Runs `work` as one user, who must come from the session and never from the request. PostgreSQL then hides everyone else's rows.
 *
 * The user is set for this transaction only (the `true`), so it ends with it, however it ends. Never set it for the session: the
 * connection pooler would pass it on to the next person. Do not call other services inside `work`, because it holds a connection.
 * Nesting is refused: the inner call would wait for a second connection while holding the first, and a small pool would lock up.
 */
export async function withUser<T>(db: Database, userId: string, work: (tx: UserTx) => Promise<T>): Promise<T> {
  if (!UUID.test(userId)) throw new Error("withUser needs a user id.");
  if (active.getStore()) throw new Error("withUser is already running. Pass its transaction on instead.");
  return active.run(true, () =>
    db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.user_id', ${userId}, true)`);
      return work(tx);
    }),
  );
}
