import { sql } from "drizzle-orm";
import { vi } from "vitest";
import type { Connections } from "@/db/multi-user";
import { sessionFor } from "../session";

// The data here is thrown away, so these tests may use the planner before it is separated by user.
process.env.PLANNER_UNSCOPED_TEST = "1";

/** Request state the actions read. Tests change it directly. */
export const request = { cookies: new Map<string, string>(), headers: new Map<string, string>(), today: "2027-03-10" };

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (request.cookies.has(name) ? { value: request.cookies.get(name) } : undefined),
    set: (name: string, value: string) => void request.cookies.set(name, value),
    delete: (name: string) => void request.cookies.delete(name),
  }),
  headers: async () => ({
    get: (name: string) => (name === "cookie" ? [...request.cookies].map((pair) => pair.join("=")).join("; ") : request.headers.get(name)) ?? null,
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, refresh: () => {} }));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
}));
vi.mock("@/lib/config", async (original) => ({ ...(await original<typeof import("@/lib/config")>()), getToday: async () => request.today }));

const { getDb } = await import("@/db");
const { getAuth } = await import("@/lib/auth");

/** Empties the in-memory database and signs in. */
export async function reset() {
  const auth = await getAuth();
  const connections = await (globalThis as unknown as { multiUserConnections: Promise<Connections> }).multiUserConnections;
  const { name, value } = await sessionFor(auth, connections.auth, "tester@example.com");
  request.cookies = new Map([[name, value]]);
  request.headers = new Map();
  const db = await getDb();
  await db.execute(sql`truncate tasks, habits, habit_logs, point_events, journal, goals, goal_subtasks, content, transactions, health_logs, reviews, events, month_plans, vision_items, settings restart identity cascade`);
  request.today = "2027-03-10";
  return db;
}
