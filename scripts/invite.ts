/**
 * Invites someone to the planner on this computer: `npm run invite`, or `npm run invite -- --owner` for the one owner.
 * `npm run invite -- --production` invites the owner of the live planner, once, with the address of planner_migrator. Everyone else is
 * invited on the admin page. Asks for the address, so that it does not end up in the shell history.
 */
import { createInterface } from "node:readline/promises";
import { loadEnvConfig } from "@next/env";
import { connect } from "../db/connect";
import { DatabaseSafetyError, parseTarget, readLabel } from "../db/environment";
import { addInvite, InviteError } from "../db/invites";
import { embeddedDir, openEmbedded } from "../db/multi-user";
import { checkBranch, productionUrl } from "./production";
import { confirmTyped, fail } from "./prompt";

async function askAddress(role: string) {
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  const email = await prompt.question(`Google address to invite as ${role}: `);
  prompt.close();
  return email;
}

async function inviteProductionOwner() {
  const url = productionUrl();
  const target = parseTarget(url);
  const { db, close } = await connect(url, { environment: "production" });
  try {
    const branch = await checkBranch(db, target.host);
    if ((await readLabel(db)) !== "production") throw new DatabaseSafetyError("This database is not labelled as production.");
    const email = await askAddress("owner");
    await confirmTyped("This invites the owner of the LIVE planner.", `invite owner ${branch ?? target.host} ${target.database}`);
    try {
      await addInvite(db, email, "owner");
    } catch (error) {
      throw error instanceof InviteError ? error : new Error("That did not work. Nothing was changed."); // the driver's message holds the address
    }
  } finally {
    await close();
  }
  console.log("Invited for 14 days. Sign in on the live site with that Google account.");
}

async function main() {
  if (process.argv.includes("--production")) return inviteProductionOwner();
  loadEnvConfig(process.cwd(), true, { info: () => {}, error: console.error });
  if (process.env.PLANNER_DATABASE_URL || process.env.AUTH_DATABASE_URL || process.env.VERCEL) {
    throw new DatabaseSafetyError("This works on the embedded local database only. Nothing was changed.");
  }
  const role = process.argv.includes("--owner") ? "owner" : "member";
  const email = await askAddress(role);
  const { admin, close } = await openEmbedded(embeddedDir(process.env.PLANNER_TEST_DB));
  try {
    await addInvite(admin, email, role);
  } finally {
    await close();
  }
  console.log("Invited for 14 days. They can now sign in with that Google account.");
}

main().catch(fail);
