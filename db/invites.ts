import { and, eq, isNull } from "drizzle-orm";
import { invites, users } from "./auth-schema";
import type { Database } from "./connect";

/** Invites an address for 14 days. An earlier open invite is replaced. Only the owner of the tables can invite the owner. */
export async function addInvite(db: Database, address: string, role: "owner" | "member" = "member") {
  const email = address.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("That is not an email address.");
  await db.transaction(async (tx) => {
    if ((await tx.select({ id: users.id }).from(users).where(eq(users.email, email))).length > 0) throw new Error("That person already has an account.");
    if (role === "owner" && (await tx.select({ id: users.id }).from(users).where(eq(users.role, "owner"))).length > 0) throw new Error("There is already an owner.");
    await tx.update(invites).set({ revokedAt: new Date() }).where(and(eq(invites.email, email), isNull(invites.acceptedAt), isNull(invites.revokedAt)));
    await tx.insert(invites).values({ email, role });
  });
}
