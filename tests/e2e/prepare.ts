/** Creates the throwaway sign-in database of one test server, with its invites, before the server starts. */
import { addInvite } from "../../db/invites";
import { embeddedDir, openEmbedded } from "../../db/multi-user";

async function main() {
  const dir = process.env.PLANNER_TEST_DB;
  if (!dir?.startsWith(".data/e2e")) throw new Error("Only for the browser tests.");
  const { admin, close } = await openEmbedded(embeddedDir(dir));
  for (const name of ["friend", "leaver", "page"]) await addInvite(admin, `${name}@example.com`);
  await close();
}
void main();
