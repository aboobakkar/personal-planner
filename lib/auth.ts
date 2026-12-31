import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { connectMultiUser, type Connections } from "@/db/multi-user";
import { readAuthSettings } from "./auth-settings";
import { createAuth, type Auth } from "./better-auth";

export type User = { id: string; name: string; email: string; role: "owner" | "member" };

const shared = globalThis as unknown as { multiUserConnections?: Promise<Connections> };
let instance: Auth | undefined;

export async function getAuth(): Promise<Auth> {
  // Request time only: stops `next build` from opening the database while prerendering.
  await connection();
  const settings = readAuthSettings();
  shared.multiUserConnections ??= connectMultiUser().catch((error) => {
    shared.multiUserConnections = undefined;
    throw error;
  });
  const { auth } = await shared.multiUserConnections;
  // Open to new people, but the database creates an account only for a verified address with an open invite.
  return (instance ??= createAuth(auth, settings, { allowSignUp: true }));
}

/**
 * Who is signed in, or null. Takes no arguments on purpose: the answer comes only from the signed session cookie and the session
 * in the database, never from anything else in the request. Read once per page; a database problem is an error, not "nobody".
 */
export const currentUser = cache(async (): Promise<User | null> => {
  const cookie = (await headers()).get("cookie");
  if (!cookie) return null;
  const auth = await getAuth();
  const session = await auth.api.getSession({ headers: new Headers({ cookie }) });
  // Disabling an account already ends its sessions in the database. This is the second lock.
  if (!session || session.user.disabledAt) return null;
  const { id, name, email, role } = session.user;
  return { id, name, email, role: role === "owner" ? "owner" : "member" };
});

/** Every page and server action calls this itself: actions are public endpoints, and a page can be rendered without its layout. */
export async function requireUser(): Promise<User> {
  return (await currentUser()) ?? redirect("/login");
}

/**
 * The planner's data is not separated by user until step 6 of the multi-user plan, so for now it is closed to everyone.
 * It opens only for the browser and action tests, whose database is thrown away, and never on Vercel. Step 6 removes this.
 */
const plannerOpen = () => process.env.PLANNER_UNSCOPED_TEST === "1" && Boolean(process.env.PLANNER_TEST_DB) && !process.env.VERCEL;

export async function requirePlanner(): Promise<User> {
  const user = await requireUser();
  if (!plannerOpen()) redirect("/welcome");
  return user;
}

/** Ends the session in the database and removes its cookie. */
export async function endSession() {
  const cookie = (await headers()).get("cookie");
  if (!cookie) return;
  const auth = await getAuth();
  const request = { headers: new Headers({ cookie }) };
  await auth.api.signOut(request);
  // Better Auth only logs a failed deletion. Someone who sees the login page must really be signed out.
  if (await auth.api.getSession(request)) throw new Error("Signing out failed.");
  const { name, attributes } = (await auth.$context).authCookies.sessionToken;
  const { httpOnly, secure, path } = attributes;
  // Written out instead of `delete`: browsers ignore a change to a "__Secure-" cookie that is not itself marked secure.
  (await cookies()).set(name, "", { httpOnly, secure, path, sameSite: "lax", maxAge: 0 });
}
