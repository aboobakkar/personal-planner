"use server";

import { and, eq, isNull } from "drizzle-orm";
import { refresh } from "next/cache";
import { feedback, invites, sessions, users } from "@/db/auth-schema";
import { addInvite, InviteError } from "@/db/invites";
import { asOwner } from "@/db/people";
import type { ActionResult } from "./actions";

/** Every action here goes through asOwner(). None can reach planner data, change a role, or sign in as someone else. */

function cleanId(id: unknown): string {
  if (typeof id !== "string" || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) throw new Error("Invalid id");
  return id;
}
/** The owner's own account is left alone by all of them. The database refuses it too. */
const member = (id: unknown) => and(eq(users.id, cleanId(id)), eq(users.role, "member"));

export async function inviteMember(email: string, days: number): Promise<ActionResult> {
  const result = await asOwner(async (db): Promise<ActionResult> => {
    try {
      await addInvite(db, String(email), "member", days);
      return {};
    } catch (error) {
      if (error instanceof InviteError) return { error: error.message };
      throw error;
    }
  });
  if (!result.error) refresh();
  return result;
}

export async function revokeInvite(id: string) {
  await asOwner((db) => db.update(invites).set({ revokedAt: new Date() }).where(and(eq(invites.id, cleanId(id)), isNull(invites.acceptedAt), isNull(invites.revokedAt))));
  refresh();
}

/** Disabling signs the person out everywhere and keeps their data. */
export async function setDisabled(id: string, disabled: boolean) {
  await asOwner((db) => db.update(users).set({ disabledAt: disabled === true ? new Date() : null }).where(member(id)));
  refresh();
}

export async function endSessionsOf(id: string) {
  await asOwner(async (db) => {
    const [found] = await db.select({ id: users.id }).from(users).where(member(id));
    if (found) await db.delete(sessions).where(eq(sessions.userId, found.id));
  });
  refresh();
}

export async function setFeedbackHandled(id: string, handled: boolean) {
  await asOwner((db) => db.update(feedback).set({ handledAt: handled === true ? new Date() : null }).where(eq(feedback.id, cleanId(id))));
  refresh();
}

/** For someone who asks for it. The typed address stops a slip of the finger. */
export async function removeAccount(id: string, typedAddress: string): Promise<ActionResult> {
  const result = await asOwner(async (db): Promise<ActionResult> => {
    const address = typeof typedAddress === "string" ? typedAddress.trim().toLowerCase() : "";
    const removed = await db.delete(users).where(and(member(id), eq(users.email, address))).returning({ id: users.id });
    return removed.length > 0 ? {} : { error: "That is not the address of this account." };
  });
  if (!result.error) refresh();
  return result;
}
