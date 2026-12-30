"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";
import { applyTheme, readTheme, THEMES, type Theme } from "./theme-script";


const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  const onChange = () => applyTheme(readTheme());
  media.addEventListener("change", onChange);
  return () => {
    listeners.delete(listener);
    media.removeEventListener("change", onChange);
  };
};

const ICONS = { auto: Monitor, light: Sun, dark: Moon };

export function ThemeToggle() {
  const theme = useSyncExternalStore<Theme>(subscribe, readTheme, () => "auto");
  const Icon = ICONS[theme];
  const next = THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length];

  return (
    <button
      type="button"
      onClick={() => {
        localStorage.setItem("theme", next);
        applyTheme(next);
        listeners.forEach((l) => l());
      }}
      title={`Theme: ${theme}. Switch to ${next}.`}
      aria-label={`Theme: ${theme}. Switch to ${next}.`}
      className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full border border-white/70 bg-white/80 px-3 text-xs font-semibold capitalize text-slate-700 shadow-sm backdrop-blur dark:border-white/10 dark:bg-slate-900/70 dark:text-slate-200"
    >
      <Icon className="size-4" />
      {theme}
    </button>
  );
}
