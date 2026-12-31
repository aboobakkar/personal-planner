"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { completeWelcome, type FirstChoices } from "@/app/actions";
import { DEFAULT_CATEGORIES, LIFE_CATEGORIES, STARTER_HABITS } from "@/lib/starters";
import { currencies, DEVICE, useZones, yearsAround, type Profile } from "./settings";
import { Select, type SelectOption } from "./ui/select";
import { useSave } from "./use-save";

export function WelcomeForm({ profile }: { profile: Omit<Profile, "word"> }) {
  const router = useRouter();
  const zones = useZones(profile.timeZone);
  const [error, setError] = useState("");
  const [pending, start] = useSave();

  const finish = (choices: FirstChoices | null) =>
    start(
      async () => {
        const result = await completeWelcome(choices);
        if (result.error) setError(result.error);
        else router.replace("/");
      },
      { retry: true }, // only the first one counts
    );

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        const text = (name: string) => String(form.get(name) ?? "");
        finish({
          name: text("name"), word: text("word"), year: Number(text("year")), currency: text("currency"),
          timeZone: text("timeZone") === DEVICE ? null : text("timeZone"),
          habits: form.getAll("habits").map(String), categories: form.getAll("categories").map(String),
        });
      }}
    >
      <section className="card grid gap-3 sm:grid-cols-2" aria-label="About you">
        <h2 className="card-title sm:col-span-2">About you</h2>
        <Field label="What should we call you?">
          <input name="name" defaultValue={profile.name} maxLength={40} autoComplete="given-name" className="input" />
        </Field>
        <Field label="Your word for the year (optional)">
          <input name="word" maxLength={30} placeholder="Optimistic" className="input" />
        </Field>
        <Pick label="Planning year" name="year" options={yearsAround(profile.today, profile.year)} value={String(profile.year)} />
        <Pick label="Currency" name="currency" options={currencies} value={profile.currency} />
        <Pick label="Time zone" name="timeZone" options={zones} value={profile.timeZone ?? DEVICE} />
      </section>
      <Chips title="Habits to start with" hint="Pick a few small ones, or none. You can add your own later." name="habits" items={STARTER_HABITS} />
      <Chips title="Parts of life to plan for" hint="Your goals are grouped by these." name="categories" items={LIFE_CATEGORIES} chosen={DEFAULT_CATEGORIES} />
      {error && (
        <p role="alert" className="card text-sm text-rose-800 dark:text-rose-200">
          {error}
        </p>
      )}
      <div className="card flex flex-wrap gap-2">
        <button className="btn flex-1" disabled={pending}>
          Start planning
        </button>
        <button type="button" className="btn btn-soft" disabled={pending} onClick={() => finish(null)}>
          Skip
        </button>
      </div>
    </form>
  );
}

const labelClass = "mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className={labelClass}>{label}</span>
      {children}
    </label>
  );
}

function Pick({ label, name, options, value }: { label: string; name: string; options: SelectOption[]; value: string }) {
  return (
    <div className="min-w-0">
      <span className={labelClass}>{label}</span>
      <Select aria-label={label} name={name} options={options} defaultValue={value} />
    </div>
  );
}

/** Checkboxes that look like chips. */
function Chips({ title, hint, name, items, chosen = [] }: { title: string; hint: string; name: string; items: string[]; chosen?: string[] }) {
  return (
    <fieldset className="card">
      <legend className="sr-only">{title}</legend>
      <h2 className="card-title">{title}</h2>
      <p className="muted mb-3">{hint}</p>
      <div className="flex flex-wrap gap-2">
        {items.map((item) => (
          <label
            key={item}
            className="flex min-h-10 cursor-pointer items-center rounded-full border border-moss/50 px-4 text-sm font-medium has-checked:border-moss has-checked:bg-moss has-checked:text-white has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-moss dark:border-white/30 dark:has-checked:border-moss-600 dark:has-checked:bg-moss-600 dark:has-focus-visible:outline-moss-300"
          >
            <input type="checkbox" name={name} value={item} defaultChecked={chosen.includes(item)} className="sr-only" />
            {item}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
