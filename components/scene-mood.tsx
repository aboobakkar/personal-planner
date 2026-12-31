"use client";

import { usePathname } from "next/navigation";

const MOODS: Record<string, string> = { "/": "today", "/journey": "immersive", "/settings": "plain", "/account": "plain", "/admin": "plain" };

/** Tells globals.css how much of the scenery this page should show. */
export function SceneMood() {
  return <span hidden data-scene={MOODS[usePathname()] ?? "calm"} />;
}
