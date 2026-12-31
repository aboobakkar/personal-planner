"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { addOption, deleteOption, renameOption, setName, setWord } from "@/app/actions";
import { OPTION_GROUPS, type OptionGroup } from "@/lib/options";
import { InlineEdit } from "./controls";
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

export function Preferences({ name, word, year }: { name: string; word: string; year: number }) {
  return (
    <section className="card space-y-3" aria-label="Preferences">
      <h2 className="card-title">Preferences</h2>
      <Preference label="Display name" value={name} maxLength={40} onSave={setName} />
      <Preference label={`Word for ${year}`} value={word} maxLength={30} onSave={setWord} />
    </section>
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
