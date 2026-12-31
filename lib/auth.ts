import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { users } from "@/db/auth-schema";
import { getConnections } from "@/db/connections";
import { safeError } from "@/db/safe-error";
import { readAuthSettings } from "./auth-settings";
import { createAuth, type Auth } from "./better-auth";

export type User = {
  id: string;
  name: string;
  email: string;
  role: "owner" | "member";
  sessionId: string;
  /** Within the last ten minutes. Asked for before an account can be deleted. */
  recentlySignedIn: boolean;
};

const RECENT = 10 * 60_000;

let instance: Auth | undefined;

export async function getAuth(): Promise<Auth> {
  const settings = readAuthSettings();
  const { auth } = await getConnections();
  // Open to new people, but the database creates an account only for a verified address with an open invite.
  return (instance ??= createAuth(auth, settings, { allowSignUp: true }));
}

const readSession = (auth: Auth, cookie: string) =>
  auth.api.getSession({ headers: new Headers({ cookie }) }).catch((error) => {
    throw safeError("Session check failed", error); // the original holds the session's token
  });

/** Notes the day, at most once a day. The page does not depend on it. */
async function noteActivity(id: string, lastActiveOn: string | null | undefined) {
  const today = new Date().toISOString().slice(0, 10);
  if (lastActiveOn === today) return;
  const { auth } = await getConnections();
  await auth
    .update(users)
    .set({ lastActiveOn: today })
    .where(eq(users.id, id))
    .catch((error) => console.error(safeError("Could not note activity", error).message));
}

/**
 * Who is signed in, or null. Takes no arguments on purpose: the answer comes only from the signed session cookie and the session
 * in the database, never from anything else in the request. Read once per page; a database problem is an error, not "nobody".
 */
export const currentUser = cache(async (): Promise<User | null> => {
  const cookie = (await headers()).get("cookie");
  if (!cookie) return null;
  const auth = await getAuth();
  const session = await readSession(auth, cookie);
  // Disabling an account already ends its sessions in the database. This is the second lock.
  if (!session || session.user.disabledAt) return null;
  const { id, name, email, role, lastActiveOn } = session.user;
  await noteActivity(id, lastActiveOn);
  const recentlySignedIn = Date.now() - new Date(session.session.createdAt).getTime() < RECENT;
  return { id, name, email, role: role === "owner" ? "owner" : "member", sessionId: session.session.id, recentlySignedIn };
});

/** Every page and server action calls this itself: actions are public endpoints, and a page can be rendered without its layout. */
export async function requireUser(): Promise<User> {
  return (await currentUser()) ?? redirect("/login");
}

/** Ends the session in the database and removes its cookie. */
export async function endSession() {
  const cookie = (await headers()).get("cookie");
  if (!cookie) return;
  const auth = await getAuth();
  await auth.api.signOut({ headers: new Headers({ cookie }) });
  // Better Auth only logs a failed deletion. Someone who sees the login page must really be signed out.
  if (await readSession(auth, cookie)) throw new Error("Signing out failed.");
  await removeSessionCookie();
}

export async function removeSessionCookie() {
  const auth = await getAuth();
  const { name, attributes } = (await auth.$context).authCookies.sessionToken;
  const { httpOnly, secure, path } = attributes;
  // Written out instead of `delete`: browsers ignore a change to a "__Secure-" cookie that is not itself marked secure.
  (await cookies()).set(name, "", { httpOnly, secure, path, sameSite: "lax", maxAge: 0 });
}
