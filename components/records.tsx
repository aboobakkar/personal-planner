"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { deleteRecord } from "@/app/actions";
import { formatDate, monthName } from "@/lib/dates";
import type { Subtask } from "@/lib/goals";
import type { Options } from "@/lib/options";
import { RESOURCES, type ResourceName, type Row } from "@/lib/resources";
import { GoalProgress } from "./goal-progress";
import { RecordForm } from "./record-form";
import { useSave } from "./use-save";

type View = { title: string; chips?: unknown[]; body?: (string | null)[]; image?: string };

const s = (value: unknown) => (value === null || value === undefined ? "" : String(value));
const date = (value: unknown) => (value ? formatDate(s(value)) : "");

function view(resource: ResourceName, r: Row, currency: string): View {
  switch (resource) {
    case "journal":
      return { title: s(r.title), chips: [date(r.date), s(r.mood)], body: [s(r.body)] };
    case "goals":
      return {
        title: s(r.title),
        chips: [s(r.area), r.targetDate && `by ${date(r.targetDate)}`],
        body: [s(r.notes)],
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

const GRADIENTS = ["from-[#b9a3d0] to-[#efc2da]", "from-[#a3b48a] to-[#e3e6c4]", "from-[#8d915f] to-[#d5d3a8]", "from-[#e6b0d6] to-[#fadbd3]"];

export function Item({
  resource,
  row,
  currency = "INR",
  tile = false,
  subtasks = [],
  options,
  inColumn = false,
}: {
  resource: ResourceName;
  row: Row;
  currency?: string;
  tile?: boolean;
  subtasks?: Subtask[];
  options?: Options;
  /** Inside a board column: the column names the status, and space is narrow. */
  inColumn?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [pending, start] = useSave();
  const v = view(resource, row, currency);

  if (editing) {
    return (
      <li className={`card ${tile ? "sm:col-span-2 xl:col-span-3" : ""}`}>
        <RecordForm resource={resource} row={row} options={options} stacked={inColumn} onDone={() => setEditing(false)} />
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
            {v.chips?.slice(inColumn ? 1 : 0).filter(Boolean).map((c, i) => (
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
            if (confirm(`Delete "${v.title}"${subtasks.length ? " and its sub-tasks" : ""}?`)) start(() => deleteRecord(resource, row.id), { retry: true });
          }}
        >
          <Trash2 className="size-4" />
        </button>
      </div>
      {/* Below the row above, so the list gets the full card width on phones. */}
      {resource === "goals" && <GoalProgress goalId={row.id} title={v.title} checkedOff={row.progress === 100} subtasks={subtasks} />}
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
  subtasks = [],
  options,
}: {
  resource: ResourceName;
  rows: Row[];
  defaults?: Record<string, string>;
  currency?: string;
  layout?: "list" | "tiles";
  empty: string;
  collapsible?: boolean;
  /** Sub-tasks of all listed goals. */
  subtasks?: Subtask[];
  options?: Options;
}) {
  const [adding, setAdding] = useState(false);
  const { noun } = RESOURCES[resource];
  const tile = layout === "tiles";

  return (
    <div className="space-y-4">
      {collapsible && !adding ? (
        <button type="button" className="btn w-full sm:w-auto" onClick={() => setAdding(true)}>
          <Plus className="size-4" /> Add {noun}
        </button>
      ) : (
        <div className="card">
          <RecordForm resource={resource} defaults={defaults} options={options} onDone={() => setAdding(false)} />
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
        <ul className={tile ? "grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3" : "space-y-4"}>
          {rows.map((row) => (
            <Item key={row.id} resource={resource} row={row} currency={currency} tile={tile} subtasks={subtasks.filter((t) => t.goalId === row.id)} options={options} />
          ))}
        </ul>
      )}
    </div>
  );
}
