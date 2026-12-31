import "server-only";
import { and, asc, count, desc, eq, gt, isNull, ne, sql } from "drizzle-orm";
import { notFound, unstable_rethrow } from "next/navigation";
import { requireUser, type User } from "@/lib/auth";
import { feedback, invites, sessions, users } from "./auth-schema";
import type { Database } from "./connect";
import { getConnections } from "./connections";
import { InviteError } from "./invites";
import { safeError } from "./safe-error";

/**
 * People, invites and feedback. This uses the sign-in role, which has no access to planner tables: even a mistake here cannot show
 * what anyone has planned.
 */
async function withPeople<T>(user: User, work: (db: Database, user: User) => Promise<T>): Promise<T> {
  const { auth } = await getConnections();
  try {
    return await work(auth, user);
  } catch (error) {
    unstable_rethrow(error);
    throw error instanceof InviteError ? error : safeError("People database error", error);
  }
}

/** For what someone may do with their own account. */
export const asPerson = async <T>(work: (db: Database, user: User) => Promise<T>) => withPeople(await requireUser(), work);

/** For the admin page and each of its actions. To everyone else, none of them exist. */
export async function asOwner<T>(work: (db: Database, user: User) => Promise<T>): Promise<T> {
  const user = await requireUser();
  if (user.role !== "owner") notFound();
  return withPeople(user, work);
}

export const getOverview = () =>
  asOwner(async (db) => {
    const [people, openInvites, messages] = await Promise.all([
      db
        .select({ id: users.id, name: users.name, email: users.email, role: users.role, joined: users.createdAt, lastActiveOn: users.lastActiveOn, disabledAt: users.disabledAt })
        .from(users)
        .orderBy(asc(users.createdAt)),
      db
        .select({ id: invites.id, email: invites.email, expiresAt: invites.expiresAt, expired: sql<boolean>`${invites.expiresAt} <= now()` })
        .from(invites)
        .where(and(isNull(invites.acceptedAt), isNull(invites.revokedAt)))
        .orderBy(desc(invites.createdAt)),
      db
        .select({ id: feedback.id, message: feedback.message, createdAt: feedback.createdAt, handled: sql<boolean>`${feedback.handledAt} is not null`, name: users.name, email: users.email })
        .from(feedback)
        .innerJoin(users, eq(users.id, feedback.userId))
        .orderBy(sql`${feedback.handledAt} is not null`, desc(feedback.createdAt))
        .limit(100),
    ]);
    return { people, invites: openInvites, messages };
  });

export const getDevices = () =>
  asPerson(async (db, user) =>
    (
      await db
        .select({ id: sessions.id, userAgent: sessions.userAgent, since: sessions.createdAt })
        .from(sessions)
        .where(and(eq(sessions.userId, user.id), gt(sessions.expiresAt, sql`now()`)))
        .orderBy(desc(sessions.createdAt))
    ).map(({ id, ...device }) => ({ ...device, current: id === user.sessionId })),
  );

export const endOtherSessionsOf = (db: Database, user: User) => db.delete(sessions).where(and(eq(sessions.userId, user.id), ne(sessions.id, user.sessionId)));

const MESSAGES_PER_DAY = 10;

/** False when this person has already sent many today. */
export async function addFeedback(db: Database, user: User, message: string): Promise<boolean> {
  const [{ sent }] = await db.select({ sent: count() }).from(feedback).where(and(eq(feedback.userId, user.id), gt(feedback.createdAt, sql`now() - interval '1 day'`)));
  if (sent >= MESSAGES_PER_DAY) return false;
  await db.insert(feedback).values({ userId: user.id, message });
  return true;
}
