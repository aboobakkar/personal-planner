"use client";

import * as Radix from "@radix-ui/react-select";
import { Check, ChevronDown, ChevronUp } from "lucide-react";
import { useState } from "react";

export type SelectOption = string | { value: string; label: string };

// Radix does not allow an empty item value, so "nothing chosen" needs a stand-in.
const NONE = "__none__";

type Props = {
  options: SelectOption[];
  "aria-label": string;
  /** Sends the choice with the surrounding form under this name. */
  name?: string;
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  /** Offers an empty choice, shown as a dash. */
  clearable?: boolean;
  className?: string;
};

export function Select({ options, name, value, defaultValue = "", onValueChange, clearable, className = "", "aria-label": label }: Props) {
  const [own, setOwn] = useState(defaultValue);
  const current = value ?? own;
  const items = options.map((o) => (typeof o === "string" ? { value: o, label: o } : o));
  if (clearable) items.unshift({ value: NONE, label: "—" });

  return (
    <>
      {name && <input type="hidden" name={name} value={current} />}
      <Radix.Root
        value={current || NONE}
        // Radix also calls this to restore the default when the form is reset.
        onValueChange={(next) => {
          const chosen = next === NONE ? "" : next;
          setOwn(chosen);
          onValueChange?.(chosen);
        }}
      >
        <Radix.Trigger aria-label={label} className={`input flex cursor-pointer items-center justify-between gap-2 text-left ${className}`}>
          <span className="min-w-0 truncate">
            <Radix.Value />
          </span>
          <Radix.Icon asChild>
            <ChevronDown className="size-4 shrink-0 opacity-70" />
          </Radix.Icon>
        </Radix.Trigger>
        {/* The portal keeps cards from clipping the menu. */}
        <Radix.Portal>
          <Radix.Content
            position="popper"
            sideOffset={6}
            collisionPadding={8}
            className="z-50 max-h-[min(20rem,var(--radix-select-content-available-height))] max-w-[calc(100vw-1rem)] min-w-(--radix-select-trigger-width) overflow-hidden rounded-xl border border-moss/20 bg-white/80 text-[#201c2e] shadow-lg backdrop-blur-md dark:border-white/15 dark:bg-[#171a26]/85 dark:text-[#f1eef8]"
          >
            <Radix.ScrollUpButton className="flex justify-center py-1">
              <ChevronUp className="size-4" />
            </Radix.ScrollUpButton>
            <Radix.Viewport className="p-1">
              {items.map((item) => (
                <Radix.Item
                  key={item.value}
                  value={item.value}
                  className="flex min-h-10 cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-1.5 text-base outline-none select-none data-[highlighted]:bg-moss data-[highlighted]:text-white data-[state=checked]:font-semibold data-[state=checked]:not-data-[highlighted]:bg-moss/15 dark:data-[highlighted]:bg-moss-600 dark:data-[state=checked]:not-data-[highlighted]:bg-moss-300/15"
                >
                  <span className="min-w-0 wrap-anywhere">
                    <Radix.ItemText>{item.label}</Radix.ItemText>
                  </span>
                  <Radix.ItemIndicator>
                    <Check className="size-4 shrink-0" />
                  </Radix.ItemIndicator>
                </Radix.Item>
              ))}
            </Radix.Viewport>
            <Radix.ScrollDownButton className="flex justify-center py-1">
              <ChevronDown className="size-4" />
            </Radix.ScrollDownButton>
          </Radix.Content>
        </Radix.Portal>
      </Radix.Root>
    </>
  );
}
