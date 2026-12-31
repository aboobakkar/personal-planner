"use client";

import { useEffect } from "react";

// Lives as long as the page is not loaded anew, exactly like the router's memory of visited pages.
let plannerWasOpen = false;

/** Part of every planner page. */
export function RememberPlanner() {
  useEffect(() => {
    plannerWasOpen = true;
  }, []);
  return null;
}

/**
 * Part of the login page. The router keeps visited pages in memory, so after signing out the Back button could still show them.
 * Loading the login page anew empties that memory, however someone got here: signed out, session ended or account deleted.
 */
export function ForgetPlanner() {
  useEffect(() => {
    if (plannerWasOpen) location.replace(location.href);
  }, []);
  return null;
}
