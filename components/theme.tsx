"use client";

import { Moon, Sun } from "lucide-react";
import { usePathname } from "next/navigation";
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

const ICONS = { light: Sun, dark: Moon };

export function ThemeToggle() {
  const theme = useSyncExternalStore<Theme>(subscribe, readTheme, () => "auto");

  return (
    <div role="group" aria-label="Theme" className="glass inline-flex shrink-0 gap-1 rounded-full p-1">
      {THEMES.map((option) => {
        const Icon = option === "auto" ? null : ICONS[option];
        return (
          <button
            key={option}
            type="button"
            aria-pressed={theme === option}
            aria-label={`${option} theme`}
            title={`${option} theme`}
            onClick={() => {
              localStorage.setItem("theme", option);
              applyTheme(option);
              listeners.forEach((l) => l());
            }}
            className="inline-flex h-8 min-w-9 cursor-pointer items-center justify-center rounded-full px-2 text-xs font-semibold capitalize aria-pressed:bg-moss aria-pressed:text-white dark:aria-pressed:bg-moss-600"
          >
            {Icon ? <Icon className="size-4" /> : option}
          </button>
        );
      })}
    </div>
  );
}

/** The corner toggle on every page except Today, which places its own under the progress card. */
export function HeaderThemeToggle() {
  if (usePathname() === "/") return null;
  return (
    <div className="absolute top-[max(1rem,env(safe-area-inset-top))] right-4 z-10 sm:right-6">
      <ThemeToggle />
    </div>
  );
}
