"use server";

import { and, eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { users } from "@/db/auth-schema";
import { addFeedback, asPerson, endOtherSessionsOf } from "@/db/people";
import { removeSessionCookie } from "@/lib/auth";
import type { ActionResult } from "./actions";

export async function sendFeedback(message: string): Promise<ActionResult> {
  return asPerson(async (db, user) => {
    const text = typeof message === "string" ? message.trim() : "";
    if (!text) return { error: "Write something first." };
    if (text.length > 2000) return { error: "That is too long. Please keep it under 2000 characters." };
    return (await addFeedback(db, user, text)) ? {} : { error: "You have sent a lot today. Please try again tomorrow." };
  });
}

export async function endOtherSessions() {
  await asPerson(endOtherSessionsOf);
  refresh();
}

/** Deletes the caller's own account with everything in it, at once and for good. It takes no id, so it can only ever be their own. */
export async function deleteAccount(typedAddress: string): Promise<ActionResult> {
  const result = await asPerson(async (db, user): Promise<ActionResult> => {
    if (user.role === "owner") return { error: "The owner's account cannot be deleted here." };
    if (!user.recentlySignedIn) return { error: "Please sign in again first." };
    if (typeof typedAddress !== "string" || typedAddress.trim().toLowerCase() !== user.email) return { error: "That is not the address of this account." };
    // One statement: the database removes every row that belongs to this person with it, or nothing at all.
    await db.delete(users).where(and(eq(users.id, user.id), eq(users.role, "member")));
    return {};
  });
  if (result.error) return result;
  await removeSessionCookie();
  redirect("/login?deleted=1");
}
