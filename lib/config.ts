import "server-only";
import { cookies } from "next/headers";
import { todayIn } from "./dates";

export const PLANNER_YEAR = 2027;
export const NAME = process.env.APP_NAME_GREETING || "ABOOBAKKAR";
export const CURRENCY = process.env.APP_CURRENCY || "INR";

/** The browser stores its time zone in a cookie; servers (Vercel) otherwise run in UTC. */
export async function getTimeZone(): Promise<string> {
  const fromCookie = (await cookies()).get("tz")?.value;
  for (const zone of [fromCookie && decodeURIComponent(fromCookie), process.env.APP_TIMEZONE]) {
    if (!zone) continue;
    try {
      todayIn(zone);
      return zone;
    } catch {
      // ignore an invalid zone and try the next
    }
  }
  return "Asia/Kolkata";
}

export const getToday = async () => todayIn(await getTimeZone());
