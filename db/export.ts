import "server-only";
import { eq, getTableName, is } from "drizzle-orm";
import { PgTable, type PgColumn } from "drizzle-orm/pg-core";
import { accounts, feedback, invites, sessions, users } from "./auth-schema";
import { asPerson } from "./people";
import { asUser } from "./planner";
import * as planner from "./planner-schema";

type OwnTable = PgTable & { userId: PgColumn };
/** Taken from the schema, so a table added later is exported by itself. */
const TABLES = (Object.values(planner) as unknown[]).filter((value): value is OwnTable => is(value, PgTable));

const withoutOwner = (rows: Record<string, unknown>[]) => rows.map((row) => Object.fromEntries(Object.entries(row).filter(([key]) => key !== "userId")));

/** Everything stored about the signed-in person, deleted to-dos that are still held included. */
export async function exportData() {
  const entries = await asUser(({ tx, mine }) =>
    Promise.all(TABLES.map(async (table) => [getTableName(table), withoutOwner(await tx.select().from(table).where(mine(table)))] as const)),
  );
  const account = await asPerson(async (db, { id }) => {
    const [[person], google, devices, messages, invited] = await Promise.all([
      db.select({ name: users.name, email: users.email, role: users.role, joined: users.createdAt, lastActiveOn: users.lastActiveOn }).from(users).where(eq(users.id, id)),
      db.select({ provider: accounts.providerId, accountId: accounts.accountId, since: accounts.createdAt }).from(accounts).where(eq(accounts.userId, id)),
      db.select({ userAgent: sessions.userAgent, since: sessions.createdAt, expiresAt: sessions.expiresAt }).from(sessions).where(eq(sessions.userId, id)),
      db.select({ message: feedback.message, createdAt: feedback.createdAt }).from(feedback).where(eq(feedback.userId, id)),
      db.select({ createdAt: invites.createdAt, acceptedAt: invites.acceptedAt }).from(invites).where(eq(invites.acceptedBy, id)),
    ]);
    return { ...person, signIn: google, devices, feedback: messages, invite: invited };
  });
  return {
    about: "Everything Life Planner stores about you. Amounts are in hundredths: 1999 is 19.99.",
    exportedAt: new Date().toISOString(),
    account,
    planner: Object.fromEntries(entries),
  };
}
