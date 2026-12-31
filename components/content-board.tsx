"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { saveRecord } from "@/app/actions";
import type { Options } from "@/lib/options";
import type { Row } from "@/lib/resources";
import { Item } from "./records";
import { useSave } from "./use-save";

/** One column per status. It scrolls sideways when the columns don't fit. */
export function ContentBoard({ statuses, rows, options }: { statuses: string[]; rows: Row[]; options: Options }) {
  return (
    <div className="flex snap-x items-start gap-4 overflow-x-auto pb-2">
      {statuses.map((status, i) => {
        const cards = rows.filter((r) => r.status === status);
        return (
          <section key={status} className="glass w-64 shrink-0 snap-start space-y-3 rounded-2xl p-3 md:w-auto md:min-w-52 md:flex-1 md:shrink" aria-label={status}>
            <h2 className="card-title flex items-center justify-between gap-2 px-1">
              <span className="min-w-0 wrap-anywhere">{status}</span>
              <span className="chip font-sans">{cards.length}</span>
            </h2>
            {i === 0 && <AddIdea status={status} />}
            {cards.length === 0 && i > 0 && <p className="muted px-1">Nothing here yet.</p>}
            <ul className="space-y-3 empty:hidden">
              {cards.map((row) => (
                <Item key={row.id} resource="content" row={row} options={options} inColumn />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function AddIdea({ status }: { status: string }) {
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useSave();

  if (!adding) {
    return (
      <button type="button" className="btn w-full" onClick={() => setAdding(true)}>
        <Plus className="size-4" /> Add an idea
      </button>
    );
  }
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (pending) return;
        start(async () => {
          const data = new FormData();
          data.set("title", title);
          data.set("status", status);
          const result = await saveRecord("content", null, data);
          setError(result.error ?? "");
          if (!result.error) setTitle("");
        });
      }}
    >
      <input value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setAdding(false)} required autoFocus maxLength={500} placeholder="Your idea" aria-label="New idea" className="input" />
      <div className="flex gap-2">
        <button className="btn flex-1" disabled={pending}>
          Add
        </button>
        <button type="button" className="btn btn-soft" onClick={() => setAdding(false)}>
          Close
        </button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-rose-800 dark:text-rose-200">
          {error}
        </p>
      )}
    </form>
  );
}
