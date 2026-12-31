"use client";

import { useSyncExternalStore } from "react";

const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** An on/off choice remembered on this device. */
export function useStoredFlag(key: string, fallback: boolean): [boolean, (value: boolean) => void] {
  const value = useSyncExternalStore(
    subscribe,
    () => {
      const saved = localStorage.getItem(key);
      return saved === null ? fallback : saved === "1";
    },
    () => fallback,
  );
  return [
    value,
    (next) => {
      localStorage.setItem(key, next ? "1" : "0");
      listeners.forEach((l) => l());
    },
  ];
}
