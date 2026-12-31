"use client";

import { useState } from "react";
import { saveRecord } from "@/app/actions";
import type { Options } from "@/lib/options";
import { RESOURCES, type Field, type ResourceName, type Row } from "@/lib/resources";
import { Select } from "./ui/select";
import { useSave } from "./use-save";

function initialValue(field: Field, row: Row | undefined, defaults: Record<string, string>, choices: string[]) {
  const value = row ? row[field.name] : defaults[field.name];
  if (value === null || value === undefined) return field.type === "select" && field.required ? (choices[0] ?? "") : "";
  return field.type === "money" && row ? (Number(value) / 100).toFixed(2) : String(value);
}

function Input({ field, value, choices }: { field: Field; value: string; choices: string[] }) {
  const common = { name: field.name, "aria-label": field.label, required: field.required, defaultValue: value, className: "input" };
  if (field.type === "textarea") return <textarea {...common} rows={3} maxLength={10000} placeholder={field.placeholder} />;
  if (field.type === "select") {
    // A saved choice that was since renamed or deleted stays selectable on its own record.
    const list = value && !choices.includes(value) ? [...choices, value] : choices;
    return <Select name={field.name} aria-label={field.label} defaultValue={value} options={list} clearable={!field.required} />;
  }
  const numeric = field.type === "int" || field.type === "decimal" || field.type === "money";
  return (
    <input
      {...common}
      type={numeric ? "number" : field.type}
      inputMode={field.type === "int" ? "numeric" : numeric ? "decimal" : undefined}
      step={field.type === "int" ? 1 : numeric ? "any" : undefined}
      min={numeric ? (field.min ?? 0) : undefined}
      max={numeric ? field.max : undefined}
      maxLength={500}
      placeholder={field.placeholder}
    />
  );
}

export function RecordForm({
  resource,
  row,
  defaults = {},
  onDone,
  submitLabel,
  options = {},
  stacked = false,
}: {
  resource: ResourceName;
  row?: Row;
  defaults?: Record<string, string>;
  onDone?: () => void;
  submitLabel?: string;
  options?: Options;
  /** One column, for narrow containers. */
  stacked?: boolean;
}) {
  const [pending, start] = useSave();
  const [message, setMessage] = useState<{ error: boolean; text: string }>();
  const { fields, noun } = RESOURCES[resource];

  return (
    <form
      className={stacked ? "flex flex-col gap-3" : "grid grid-cols-1 gap-3 sm:grid-cols-2"}
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const data = new FormData(form);
        start(async () => {
          const result = await saveRecord(resource, row?.id ?? null, data);
          if (result.error) return setMessage({ error: true, text: result.error });
          setMessage({ error: false, text: "Saved ✓" });
          if (!row) form.reset();
          onDone?.();
        });
      }}
    >
      {(fields as Field[]).map((field) => {
        const choices = field.group ? (options[field.group] ?? []) : (field.options ?? []);
        return (
          <label key={field.name} className={`min-w-0 ${field.wide || field.type === "textarea" ? "sm:col-span-2" : ""}`}>
            <span className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">{field.label}</span>
            <Input field={field} value={initialValue(field, row, defaults, choices)} choices={choices} />
          </label>
        );
      })}
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <button className="btn" disabled={pending}>
          {pending ? "Saving…" : (submitLabel ?? (row ? "Save changes" : `Add ${noun}`))}
        </button>
        {row && onDone && (
          <button type="button" className="btn btn-soft" onClick={onDone}>
            Cancel
          </button>
        )}
        {message && (
          <p role="status" className={`text-sm ${message.error ? "text-rose-700 dark:text-rose-300" : "text-emerald-800 dark:text-emerald-300"}`}>
            {message.text}
          </p>
        )}
      </div>
    </form>
  );
}
