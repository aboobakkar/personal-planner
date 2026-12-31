import { AsyncLocalStorage } from "node:async_hooks";
import { sql, type ExtractTablesWithRelations } from "drizzle-orm";
import type { NodePgDatabase, NodePgTransaction } from "drizzle-orm/node-postgres";

type Schema = Record<string, never>;
export type Tx = NodePgTransaction<Schema, ExtractTablesWithRelations<Schema>>;

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const active = new AsyncLocalStorage<true>();

/**
 * Runs `work` as one user. The user is set for this transaction only (the `true`), so it ends with it, however it ends.
 * Nesting is refused: an inner call would wait for a second connection while holding the first, and a small pool would lock up.
 */
export async function withUser<T>(db: NodePgDatabase<Schema>, userId: string, work: (tx: Tx) => Promise<T>): Promise<T> {
  if (!UUID.test(userId)) throw new Error("withUser needs a user id.");
  if (active.getStore()) throw new Error("withUser is already running. Pass its transaction on instead.");
  return active.run(true, () =>
    db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.user_id', ${userId}, true)`);
      return work(tx);
    }),
  );
}

/** Refuses to start with a role that row-level security does not bind. */
export async function checkRuntimeRole(db: NodePgDatabase<Schema>) {
  const { rows } = await db.execute<{ problem: string }>(sql`
    select 'may bypass row-level security' as problem from pg_roles where rolname = current_user and (rolsuper or rolbypassrls)
    union all select 'is a member of ' || r.rolname from pg_roles r where r.rolname <> current_user and pg_has_role(current_user, r.oid, 'member')
    union all select 'owns ' || tablename from pg_tables where schemaname = 'public' and tableowner = current_user
    union all select 'finds ' || relname || ' unprotected' from pg_class
      where relnamespace = 'public'::regnamespace and relkind in ('r', 'p') and not (relrowsecurity and relforcerowsecurity)
        and has_table_privilege(oid, 'select, insert, update, delete')`);
  if (rows.length > 0) throw new Error(`Unsafe database role: ${rows.map((row) => row.problem).join("; ")}.`);
}
