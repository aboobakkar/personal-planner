"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import { useOptimistic, useState, useSyncExternalStore } from "react";
import { addOption, deleteOption, renameOption, setCurrency, setName, setTimeZone, setWord, setYear } from "@/app/actions";
import { CURRENCIES } from "@/lib/money";
import { OPTION_GROUPS, type OptionGroup } from "@/lib/options";
import { InlineEdit } from "./controls";
import { Select, type SelectOption } from "./ui/select";
import { useSave } from "./use-save";

type Option = { id: number; label: string };

export function OptionList({ group, options }: { group: OptionGroup; options: Option[] }) {
  const { title, hint } = OPTION_GROUPS[group];
  const [label, setLabel] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useSave();

  return (
    <section className="card space-y-2" aria-label={title}>
      <div>
        <h2 className="card-title">{title}</h2>
        <p className="muted">{hint}</p>
      </div>
      {options.length === 0 && <p className="muted">No options yet.</p>}
      <ul>
        {options.map((option) => (
          <OptionRow key={option.id} option={option} onError={setError} />
        ))}
      </ul>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (pending) return;
          start(async () => {
            const result = await addOption(group, label);
            setError(result.error ?? "");
            if (!result.error) setLabel("");
          });
        }}
      >
        <input value={label} onChange={(e) => setLabel(e.target.value)} required maxLength={40} placeholder="New option" aria-label={`New option for ${title}`} className="input" />
        <button className="btn" disabled={pending}>
          <Plus className="size-4" /> Add
        </button>
      </form>
      {error && (
        <p role="alert" className="text-sm text-rose-800 dark:text-rose-200">
          {error}
        </p>
      )}
    </section>
  );
}

function OptionRow({ option, onError }: { option: Option; onError: (message: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [pending, start] = useSave();

  if (editing) {
    return (
      <li className="flex py-0.5">
        <InlineEdit value={option.label} maxLength={40} onSave={async (v) => onError((await renameOption(option.id, v)).error ?? "")} onClose={() => setEditing(false)} />
      </li>
    );
  }
  return (
    <li className={`flex items-center ${pending ? "opacity-40" : ""}`}>
      <span className="min-w-0 flex-1 wrap-anywhere">{option.label}</span>
      <button type="button" className="icon-btn" aria-label={`Rename ${option.label}`} onClick={() => setEditing(true)}>
        <Pencil className="size-4" />
      </button>
      <button
        type="button"
        className="icon-btn"
        aria-label={`Delete ${option.label}`}
        disabled={pending}
        onClick={() => {
          if (confirm(`Delete "${option.label}"? Records that already use it keep it.`)) {
            start(async () => onError((await deleteOption(option.id)).error ?? ""));
          }
        }}
      >
        <Trash2 className="size-4" />
      </button>
    </li>
  );
}

export const DEVICE = "device";
export const currencies = Object.entries(CURRENCIES).map(([value, name]) => ({ value, label: `${value} · ${name}` }));

// The list of time zones is the browser's own, so it is only known after the page has loaded.
let zoneNames: string[] | undefined;
const readZones = () => (zoneNames ??= Intl.supportedValuesOf("timeZone"));
const noZones: string[] = [];
const never = () => () => {};

export function useZones(chosen: string | null): SelectOption[] {
  const known = useSyncExternalStore(never, readZones, () => noZones);
  const names = [...new Set([...(chosen ? [chosen] : []), ...known])].sort();
  return [{ value: DEVICE, label: "Same as this device" }, ...names.map((value) => ({ value, label: value.replaceAll("_", " ") }))];
}

/** Last year to three years ahead, and the chosen one. */
export function yearsAround(today: string, chosen: number): string[] {
  const thisYear = Number(today.slice(0, 4));
  return [...new Set([chosen, ...Array.from({ length: 5 }, (_, i) => thisYear - 1 + i)])].sort().map(String);
}

export type Profile = { name: string; word: string; year: number; today: string; currency: string; timeZone: string | null };

export function Preferences({ profile }: { profile: Profile }) {
  const { name, word, year, currency, timeZone } = profile;
  const zones = useZones(timeZone);
  return (
    <section className="card space-y-3" aria-label="Preferences">
      <h2 className="card-title">Preferences</h2>
      <Preference label="Display name" value={name} maxLength={40} onSave={setName} />
      <Preference key={year} label={`Word for ${year}`} value={word} maxLength={30} onSave={setWord} />
      <Choice label="Planning year" value={String(year)} options={yearsAround(profile.today, year)} onSave={(value) => setYear(Number(value))} hint="Goals, month themes and the word belong to a year. Other years are kept." />
      <Choice label="Currency" value={currency} options={currencies} onSave={setCurrency} hint="Changes how amounts are shown. Nothing is converted." />
      <Choice label="Time zone" value={timeZone ?? DEVICE} options={zones} onSave={(value) => setTimeZone(value === DEVICE ? null : value)} hint="Decides when a new day starts." />
    </section>
  );
}

/** Saves as soon as something is chosen. */
function Choice({ label, value, options, hint, onSave }: { label: string; value: string; options: SelectOption[]; hint: string; onSave: (v: string) => Promise<void> }) {
  const [shown, show] = useOptimistic(value);
  const [, start] = useSave();
  return (
    <div>
      <span className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">{label}</span>
      <Select
        aria-label={label}
        options={options}
        value={shown}
        onValueChange={(next) => {
          if (!next || next === shown) return;
          start(
            async () => {
              show(next);
              await onSave(next);
            },
            { retry: true },
          );
        }}
      />
      <p className="muted mt-1">{hint}</p>
    </div>
  );
}

function Preference({ label, value, maxLength, onSave }: { label: string; value: string; maxLength: number; onSave: (v: string) => Promise<void> }) {
  const [text, setText] = useState(value);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useSave();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          await onSave(text);
          setSaved(true);
        });
      }}
    >
      <label className="block">
        <span className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">{label}</span>
        <span className="flex gap-2">
          <input
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setSaved(false);
            }}
            required
            maxLength={maxLength}
            className="input"
          />
          <button className="btn" disabled={pending}>
            {saved ? "Saved ✓" : "Save"}
          </button>
        </span>
      </label>
    </form>
  );
}
