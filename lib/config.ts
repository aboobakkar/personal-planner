import "server-only";
import { cookies } from "next/headers";
import { isTimeZone } from "./dates";

/** For people who have not chosen a time zone: the browser stores its own in a cookie. Servers (Vercel) otherwise run in UTC. */
export async function deviceTimeZone(): Promise<string> {
  let fromCookie = (await cookies()).get("tz")?.value ?? "";
  try {
    fromCookie = decodeURIComponent(fromCookie);
  } catch {
    // not one of ours; it will not be a time zone either
  }
  return [fromCookie, process.env.APP_TIMEZONE].find(isTimeZone) ?? "UTC";
}
