import { makeSignature } from "better-auth/crypto";
import { eq } from "drizzle-orm";
import { invites, users } from "@/db/auth-schema";
import type { Database } from "@/db/connect";
import type { Auth } from "@/lib/better-auth";

/** The cookie of a new session for this person, who is invited and created if needed. The full way in is in better-auth.test.ts. */
export async function sessionFor(auth: Auth, db: Database, email: string) {
  const { internalAdapter, authCookies, secret } = await auth.$context;
  let [user] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  if (!user) {
    await db.insert(invites).values({ email });
    [user] = await db.insert(users).values({ email, name: email, emailVerified: true }).returning({ id: users.id });
  }
  const { token } = await internalAdapter.createSession(user.id);
  return { userId: user.id, token, name: authCookies.sessionToken.name, value: encodeURIComponent(`${token}.${await makeSignature(token, secret)}`) };
}
