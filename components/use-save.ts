"use client";

import { unstable_rethrow, useRouter } from "next/navigation";
import { useCallback, useTransition } from "react";
import { showToast } from "./toast";

type Work = () => Promise<unknown>;

/** The proxy redirects every request without a session, saves included, and a redirected save only looks like a failure. */
const sessionEnded = () =>
  fetch(location.href, { method: "HEAD", redirect: "manual" }).then(
    (response) => response.type === "opaqueredirect",
    () => false,
  );

/**
 * `useTransition` for saving. A failed save shows a message instead of replacing the page with the error screen,
 * and React puts optimistic changes back by itself when the transition ends.
 *
 * Pass `retry` only for work that is safe to repeat: the first request may have reached the server.
 */
export function useSave(): [boolean, (work: Work, options?: { retry?: boolean }) => void] {
  const router = useRouter();
  const [pending, start] = useTransition();
  const save = useCallback(
    function save(work: Work, options?: { retry?: boolean }) {
      start(async () => {
        try {
          await work();
        } catch (error) {
          unstable_rethrow(error);
          if (navigator.onLine && (await sessionEnded())) return router.push("/login");
          showToast({
            error: true,
            text: navigator.onLine ? "That could not be saved. Please try again." : "You are offline, so that was not saved.",
            action: options?.retry ? { label: "Retry", run: () => save(work, options) } : undefined,
          });
        }
      });
    },
    [start, router],
  );
  return [pending, save];
}
