"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { todayIn } from "@/lib/dates";

/** A new day can change which month a form is for, so text that is not saved yet comes first. */
const hasUnsavedText = () =>
  [...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("form input:not([type=hidden]), form textarea")].some((el) => el.value !== el.defaultValue);

/** Tells the server the device's time zone, and reloads the data when a new day starts. `timeZone` is the one chosen in Settings, if any. */
export function DaySync({ timeZone }: { timeZone?: string | null }) {
  const router = useRouter();
  useEffect(() => {
    let shownDay: string | undefined;
    const sync = () => {
      const device = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const today = todayIn(timeZone ?? device);
      shownDay ??= today;
      const cookie = `tz=${encodeURIComponent(device)}`;
      const moved = !document.cookie.split("; ").includes(cookie);
      if (!moved && today === shownDay) return;
      if (hasUnsavedText()) return; // tried again within a minute
      if (moved) document.cookie = `${cookie}; path=/; max-age=31536000; samesite=lax`;
      shownDay = today;
      router.refresh();
    };
    sync();
    // Timers sleep with the device, so the day is also checked whenever the page is looked at again.
    const timer = setInterval(sync, 60_000);
    const onVisible = () => document.visibilityState === "visible" && sync();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [router, timeZone]);
  return null;
}
