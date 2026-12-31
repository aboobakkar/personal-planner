import "server-only";
import { connection } from "next/server";
import { connectMultiUser, type Connections } from "./multi-user";

const shared = globalThis as unknown as { multiUserConnections?: Promise<Connections> };

/** The app's two connections, opened once. Planner data is reached only through asUser() in db/planner.ts. */
export async function getConnections(): Promise<Connections> {
  // Request time only: stops `next build` from opening the database while prerendering.
  await connection();
  return (shared.multiUserConnections ??= connectMultiUser().catch((error) => {
    shared.multiUserConnections = undefined;
    throw error;
  }));
}
