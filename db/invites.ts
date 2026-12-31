import { and, eq, isNull, sql } from "drizzle-orm";
import { invites, users } from "./auth-schema";
import type { Database } from "./connect";

/** Its message is safe to show. */
export class InviteError extends Error {}

export const INVITE_DAYS = 14;

/** Invites an address. An earlier open invite is replaced. Only the owner of the tables can invite the owner. */
export async function addInvite(db: Database, address: string, role: "owner" | "member" = "member", days = INVITE_DAYS) {
  if (!Number.isInteger(days) || days < 1 || days > 60) throw new InviteError("An invite lasts 1 to 60 days.");
  const email = address.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new InviteError("That is not an email address.");
  await db.transaction(async (tx) => {
    if ((await tx.select({ id: users.id }).from(users).where(eq(users.email, email))).length > 0) throw new InviteError("That person already has an account.");
    if (role === "owner" && (await tx.select({ id: users.id }).from(users).where(eq(users.role, "owner"))).length > 0) throw new InviteError("There is already an owner.");
    await tx.update(invites).set({ revokedAt: new Date() }).where(and(eq(invites.email, email), isNull(invites.acceptedAt), isNull(invites.revokedAt)));
    await tx.insert(invites).values({ email, role, expiresAt: sql`now() + make_interval(days => ${days})` });
  });
}
