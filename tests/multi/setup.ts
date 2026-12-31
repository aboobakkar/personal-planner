import { sql, type SQL } from "drizzle-orm";
import { invites, users } from "@/db/auth-schema";
import { connect, multiUserMigrations } from "@/db/connect";

/** An empty database with the multi-user schema: in memory, or the labelled local server in DATABASE_URL. */
export const { db, migrate } = await connect(undefined, { migrations: multiUserMigrations });
await migrate();

export const rows = async <T>(query: SQL) => ((await db.execute(query)) as unknown as { rows: T[] }).rows;
/** Everything that refers to a user goes with them, in one statement and without the triggers that protect the owner. */
export const empty = () => db.execute(sql`truncate users, invites, verifications, rate_limits restart identity cascade`);
/** The PostgreSQL error code, which drizzle wraps. */
export const code = (run: Promise<unknown>) => run.then(() => "no error", (e: { code?: string; cause?: { code?: string } }) => e.cause?.code ?? e.code ?? String(e));

export const invite = (email: string, values: Partial<typeof invites.$inferInsert> = {}) => db.insert(invites).values({ email, ...values });
export const signUp = async (email: string, values: Partial<typeof users.$inferInsert> = {}) =>
  (await db.insert(users).values({ email, name: email, emailVerified: true, ...values }).returning({ id: users.id }))[0].id;
export async function addUser(email: string, role: "owner" | "member" = "member") {
  await invite(email, { role });
  return signUp(email);
}
