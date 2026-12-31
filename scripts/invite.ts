/**
 * Invites someone to the planner on this computer: `npm run invite`, or `npm run invite -- --owner` for the one owner.
 * Asks for the address, so that it does not end up in the shell history. Works on the embedded local database only.
 */
import { createInterface } from "node:readline/promises";
import { loadEnvConfig } from "@next/env";
import { DatabaseSafetyError } from "../db/environment";
import { addInvite } from "../db/invites";
import { embeddedDir, openEmbedded } from "../db/multi-user";
import { fail } from "./prompt";

async function main() {
  loadEnvConfig(process.cwd(), true, { info: () => {}, error: console.error });
  if (process.env.PLANNER_DATABASE_URL || process.env.AUTH_DATABASE_URL || process.env.VERCEL) {
    throw new DatabaseSafetyError("This works on the embedded local database only. Nothing was changed.");
  }
  const role = process.argv.includes("--owner") ? "owner" : "member";
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  const email = await prompt.question(`Google address to invite as ${role}: `);
  prompt.close();
  const { admin, close } = await openEmbedded(embeddedDir(process.env.PLANNER_TEST_DB));
  try {
    await addInvite(admin, email, role);
  } finally {
    await close();
  }
  console.log("Invited for 14 days. They can now sign in with that Google account.");
}

main().catch(fail);
