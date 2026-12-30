import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE, verifyToken } from "./session";

/** Server actions are public endpoints, so every one of them calls this, not only the proxy. */
export async function requireAuth() {
  const jar = await cookies();
  if (!(await verifyToken(jar.get(SESSION_COOKIE)?.value))) redirect("/login");
}
