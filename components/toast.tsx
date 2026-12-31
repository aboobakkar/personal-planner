"use client";

import { X } from "lucide-react";
import { useEffect, useSyncExternalStore } from "react";

type Toast = { id: number; text: string; error?: boolean; action?: { label: string; run: () => void } };

let current: Toast | undefined;
let nextId = 1;
const listeners = new Set<() => void>();

function set(toast: Toast | undefined) {
  current = toast;
  listeners.forEach((l) => l());
}

/** Shows one short message at a time; a new one replaces the last. */
export const showToast = (toast: Omit<Toast, "id">) => set({ ...toast, id: nextId++ });

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export function Toaster() {
  const toast = useSyncExternalStore(subscribe, () => current, () => undefined);

  useEffect(() => {
    // Errors stay until dismissed: they need something from the user.
    if (!toast || toast.error) return;
    const timer = setTimeout(() => set(undefined), 8000);
    return () => clearTimeout(timer);
  }, [toast]);

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-50 flex justify-center px-4 lg:bottom-6">
      {/* Both regions are always present, so screen readers announce what appears in them. */}
      <div role="status">{toast && !toast.error && <Message key={toast.id} toast={toast} />}</div>
      <div role="alert">{toast?.error && <Message key={toast.id} toast={toast} />}</div>
    </div>
  );
}

function Message({ toast }: { toast: Toast }) {
  return (
    <div className="pointer-events-auto flex max-w-md items-center gap-1 rounded-2xl bg-[#262b18] py-1 pr-1 pl-4 text-sm text-white shadow-lg dark:bg-[#f1eef8] dark:text-[#201c2e]">
      <p className="min-w-0 py-2 wrap-anywhere">{toast.text}</p>
      {toast.action && (
        <button
          type="button"
          className="min-h-11 shrink-0 cursor-pointer px-3 font-bold underline"
          onClick={() => {
            set(undefined);
            toast.action?.run();
          }}
        >
          {toast.action.label}
        </button>
      )}
      <button type="button" aria-label="Dismiss" className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center" onClick={() => set(undefined)}>
        <X className="size-4" />
      </button>
    </div>
  );
}
