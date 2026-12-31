import { vi } from "vitest";
import type { Database } from "@/db/connect";
import { sessionFor } from "../session";
import { admin, app, auth, empty } from "../multi/setup";

vi.useFakeTimers({ toFake: ["Date"] });
/** What the browser sends, and the day it is (nine o'clock, UTC). Tests change it directly. */
export const request = {
  cookies: new Map<string, string>(),
  get today() {
    return new Date().toISOString().slice(0, 10);
  },
  set today(day: string) {
    vi.setSystemTime(`${day}T09:00:00Z`);
  },
};

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (request.cookies.has(name) ? { value: request.cookies.get(name) } : undefined), set: (name: string, value: string) => void request.cookies.set(name, value) }),
  headers: async () => ({ get: (name: string) => (name === "cookie" ? [...request.cookies].map((pair) => pair.join("=")).join("; ") : null) }),
}));
vi.mock("next/cache", () => ({ refresh: () => {} }));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw Object.assign(new Error(`REDIRECT ${url}`), { digest: "NEXT_REDIRECT" });
  },
  notFound: () => {
    throw Object.assign(new Error("NOT FOUND"), { digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
  },
  unstable_rethrow: (error: { digest?: string }) => {
    if (error.digest) throw error;
  },
  usePathname: () => "/",
  useRouter: () => ({}),
}));
vi.stubEnv("APP_TIMEZONE", "UTC");

/** The connection the planner code gets: the restricted role, unless a test shows that the app's own filters are enough. */
export function plannerUses(planner: Database) {
  (globalThis as unknown as { multiUserConnections: unknown }).multiUserConnections = Promise.resolve({ planner, auth });
}
plannerUses(app);

const { getAuth } = await import("@/lib/auth");
export async function signInAs(email: string) {
  const { name, value, userId } = await sessionFor(await getAuth(), auth, email);
  request.cookies = new Map([[name, value]]);
  return userId;
}

/** Empties the database and signs in. The result reads as administrator, to see everything that is really stored. */
export async function reset() {
  await empty();
  request.today = "2027-03-10";
  await signInAs("tester@example.com");
  return admin;
}
