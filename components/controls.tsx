"use client";

import { Check } from "lucide-react";
import { useTransition } from "react";

export function CheckButton({ done, label, onClick, className = "" }: { done: boolean; label: string; onClick: () => void; className?: string }) {
  return (
    <button type="button" role="checkbox" aria-checked={done} aria-label={label} onClick={onClick} className={`flex size-10 shrink-0 cursor-pointer items-center justify-center ${className}`}>
      <span
        className={`flex size-6 items-center justify-center rounded-lg border-2 transition ${done ? "border-moss bg-moss text-white dark:border-moss-300 dark:bg-moss-300 dark:text-moss" : "border-moss/40 dark:border-slate-400"}`}
      >
        {done && <Check className="size-4" />}
      </span>
    </button>
  );
}

/** A title that turns into an input for renaming. */
export function InlineEdit({ value, onSave, onClose, maxLength = 200 }: { value: string; onSave: (v: string) => Promise<void>; onClose: () => void; maxLength?: number }) {
  const [pending, start] = useTransition();
  return (
    <form
      className="flex min-w-0 flex-1 gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const next = String(new FormData(e.currentTarget).get("value"));
        start(async () => {
          await onSave(next);
          onClose();
        });
      }}
    >
      <input name="value" defaultValue={value} required maxLength={maxLength} autoFocus className="input" aria-label="Name" onKeyDown={(e) => e.key === "Escape" && onClose()} />
      <button className="btn" disabled={pending}>
        Save
      </button>
    </form>
  );
}
