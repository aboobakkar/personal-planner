"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import { deleteRecord } from "@/app/actions";
import { formatDate, monthName } from "@/lib/dates";
import { RESOURCES, type ResourceName, type Row } from "@/lib/resources";
import { RecordForm } from "./record-form";

type View = { title: string; chips?: unknown[]; body?: (string | null)[]; progress?: number; image?: string };

const s = (value: unknown) => (value === null || value === undefined ? "" : String(value));
const date = (value: unknown) => (value ? formatDate(s(value)) : "");

function view(resource: ResourceName, r: Row, currency: string): View {
  switch (resource) {
    case "journal":
      return { title: s(r.title), chips: [date(r.date), s(r.mood)], body: [s(r.body)] };
    case "goals":
      return {
        title: s(r.title),
        chips: [s(r.area), r.targetDate && `by ${date(r.targetDate)}`, Number(r.progress) === 100 && "Done 🎉"],
        body: [s(r.notes)],
        progress: Number(r.progress),
      };
    case "content":
      return { title: s(r.title), chips: [s(r.status), s(r.platform), date(r.publishDate)], body: [s(r.notes)] };
    case "transactions": {
      const amount = new Intl.NumberFormat("en-IN", { style: "currency", currency }).format(Number(r.amount) / 100);
      return { title: `${r.kind === "Expense" ? "−" : "+"}${amount} · ${s(r.category)}`, chips: [s(r.kind), date(r.date)], body: [s(r.notes)] };
    }
    case "healthLogs":
      return {
        title: date(r.date),
        chips: [r.weight && `${r.weight} kg`, r.sleep && `${r.sleep} h sleep`, r.water !== null && `${r.water} glasses`, r.steps !== null && `${r.steps} steps`],
        body: [s(r.notes)],
      };
    case "reviews":
      return {
        title: monthName(s(r.month)),
        chips: [r.rating !== null && `${r.rating}/10`],
        body: [
          r.wins ? `Went well: ${r.wins}` : null,
          r.challenges ? `Hard: ${r.challenges}` : null,
          r.lessons ? `Learned: ${r.lessons}` : null,
          r.letGo ? `Letting go: ${r.letGo}` : null,
          r.nextFocus ? `Next focus: ${r.nextFocus}` : null,
        ],
      };
    case "events":
      return { title: s(r.title), chips: [date(r.date), s(r.time)], body: [s(r.notes)] };
    case "monthPlans":
      return { title: `${monthName(s(r.month))}: ${s(r.theme)}`, body: [s(r.intention)] };
    case "visionItems":
      return { title: s(r.title), chips: [s(r.category)], body: [s(r.caption)], image: s(r.imageUrl) };
  }
}

const GRADIENTS = ["from-violet-300 to-pink-200", "from-sky-300 to-indigo-200", "from-emerald-300 to-teal-100", "from-rose-300 to-amber-100"];

function Item({ resource, row, currency, tile }: { resource: ResourceName; row: Row; currency: string; tile: boolean }) {
  const [editing, setEditing] = useState(false);
  const [pending, start] = useTransition();
  const v = view(resource, row, currency);

  if (editing) {
    return (
      <li className={`card ${tile ? "sm:col-span-2 xl:col-span-3" : ""}`}>
        <RecordForm resource={resource} row={row} onDone={() => setEditing(false)} />
      </li>
    );
  }
  return (
    <li className={`card ${tile ? "overflow-hidden" : ""} ${pending ? "opacity-40" : ""}`}>
      {tile && (
        <div className={`-mx-4 -mt-4 mb-3 h-40 bg-linear-to-br sm:-mx-5 sm:-mt-5 ${GRADIENTS[row.id % GRADIENTS.length]}`}>
          {v.image && (
            // Images come from any address the user pastes, so next/image is not used.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={v.image} alt="" referrerPolicy="no-referrer" loading="lazy" className="size-full object-cover" />
          )}
        </div>
      )}
      <div className="flex items-start gap-1">
        <div className="min-w-0 flex-1 wrap-anywhere">
          <h3 className="font-semibold">{v.title}</h3>
          <div className="mt-1 flex flex-wrap gap-1.5 empty:hidden">
            {v.chips?.filter(Boolean).map((c, i) => (
              <span key={i} className="chip">
                {String(c)}
              </span>
            ))}
          </div>
          {v.body?.filter(Boolean).map((line, i) => (
            <p key={i} className="muted mt-2 whitespace-pre-wrap">
              {line}
            </p>
          ))}
          {v.progress !== undefined && (
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-white/10" role="progressbar" aria-valuenow={v.progress} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full rounded-full bg-linear-to-r from-violet-500 to-pink-400" style={{ width: `${v.progress}%` }} />
            </div>
          )}
        </div>
        <button type="button" className="icon-btn" aria-label={`Edit ${v.title}`} onClick={() => setEditing(true)}>
          <Pencil className="size-4" />
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label={`Delete ${v.title}`}
          disabled={pending}
          onClick={() => {
            if (confirm(`Delete "${v.title}"?`)) start(() => deleteRecord(resource, row.id));
          }}
        >
          <Trash2 className="size-4" />
        </button>
      </div>
    </li>
  );
}

export function Records({
  resource,
  rows,
  defaults,
  currency = "INR",
  layout = "list",
  empty,
  collapsible = true,
}: {
  resource: ResourceName;
  rows: Row[];
  defaults?: Record<string, string>;
  currency?: string;
  layout?: "list" | "tiles";
  empty: string;
  collapsible?: boolean;
}) {
  const [adding, setAdding] = useState(false);
  const { noun } = RESOURCES[resource];
  const tile = layout === "tiles";

  return (
    <div className="space-y-3">
      {collapsible && !adding ? (
        <button type="button" className="btn w-full sm:w-auto" onClick={() => setAdding(true)}>
          <Plus className="size-4" /> Add {noun}
        </button>
      ) : (
        <div className="card">
          <RecordForm resource={resource} defaults={defaults} onDone={() => setAdding(false)} />
          {collapsible && (
            <button type="button" className="muted mt-2 cursor-pointer underline" onClick={() => setAdding(false)}>
              Close
            </button>
          )}
        </div>
      )}
      {rows.length === 0 ? (
        <p className="card muted text-center">{empty}</p>
      ) : (
        <ul className={tile ? "grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3" : "space-y-3"}>
          {rows.map((row) => (
            <Item key={row.id} resource={resource} row={row} currency={currency} tile={tile} />
          ))}
        </ul>
      )}
    </div>
  );
}
