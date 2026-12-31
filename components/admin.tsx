"use client";

import { useState } from "react";
import { endSessionsOf, inviteMember, removeAccount, revokeInvite, setDisabled, setFeedbackHandled } from "@/app/admin-actions";
import { Select } from "./ui/select";
import { useSave } from "./use-save";

const Problem = ({ text }: { text: string }) =>
  text && (
    <p role="alert" className="text-sm text-rose-800 dark:text-rose-200">
      {text}
    </p>
  );
const row = "space-y-2 py-3 first:pt-0 last:pb-0";
const small = "btn btn-soft";

const DAYS = [7, 14, 30].map((days) => ({ value: String(days), label: `${days} days` }));

export function InviteForm() {
  const [email, setEmail] = useState("");
  const [days, setDays] = useState("14");
  const [error, setError] = useState("");
  const [pending, start] = useSave();
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const result = await inviteMember(email, Number(days));
          setError(result.error ?? "");
          if (!result.error) setEmail("");
        });
      }}
    >
      <div className="flex flex-wrap gap-2">
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={254} autoComplete="off" placeholder="name@example.com" aria-label="Google address to invite" className="input min-w-0 flex-[1_1_12rem]" />
        <Select aria-label="Valid for" options={DAYS} value={days} onValueChange={setDays} className="w-32!" />
        <button className="btn" disabled={pending}>
          Invite
        </button>
      </div>
      <Problem text={error} />
    </form>
  );
}

export function InviteItem({ id, email, status }: { id: string; email: string; status: string }) {
  const [pending, start] = useSave();
  return (
    <li className={`flex flex-wrap items-center justify-between gap-2 ${row}`}>
      <div className="min-w-0">
        <p className="wrap-anywhere">{email}</p>
        <p className="muted">{status}</p>
      </div>
      <button type="button" className={small} disabled={pending} aria-label={`Revoke the invite of ${email}`} onClick={() => start(() => revokeInvite(id), { retry: true })}>
        Revoke
      </button>
    </li>
  );
}

type Person = { id: string; name: string; email: string; owner: boolean; disabled: boolean };

export function PersonItem({ person, details }: { person: Person; details: string }) {
  const { id, name, email, owner, disabled } = person;
  const [deleting, setDeleting] = useState(false);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useSave();
  return (
    <li className={row}>
      <div>
        <p className="flex flex-wrap items-center gap-2 font-medium">
          <span className="wrap-anywhere">{name}</span>
          {owner && <span className="chip">Owner</span>}
          {disabled && <span className="chip chip-late">Disabled</span>}
        </p>
        <p className="muted wrap-anywhere">{email}</p>
        <p className="muted">{details}</p>
      </div>
      {!owner && (
        <div role="group" aria-label={`Actions for ${email}`} className="flex flex-wrap gap-2">
          <button
            type="button"
            className={small}
            disabled={pending}
            onClick={() => {
              if (disabled || confirm(`Disable ${email}? They are signed out everywhere. Their data is kept.`)) start(() => setDisabled(id, !disabled), { retry: true });
            }}
          >
            {disabled ? "Enable" : "Disable"}
          </button>
          <button type="button" className={small} disabled={pending} onClick={() => start(() => endSessionsOf(id), { retry: true })}>
            Sign out everywhere
          </button>
          <button type="button" className={small} aria-expanded={deleting} onClick={() => setDeleting(!deleting)}>
            Delete…
          </button>
        </div>
      )}
      {deleting && (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => setError((await removeAccount(id, typed)).error ?? ""));
          }}
        >
          <label className="block">
            <span className="muted mb-1 block wrap-anywhere">This removes the account and everything in it for good. Type {email} to confirm.</span>
            <input value={typed} onChange={(e) => setTyped(e.target.value)} required autoComplete="off" autoCapitalize="none" spellCheck={false} className="input" />
          </label>
          <Problem text={error} />
          <button className="btn bg-rose-800 hover:bg-rose-900 dark:bg-rose-800 dark:hover:bg-rose-700" disabled={pending}>
            Delete this account
          </button>
        </form>
      )}
    </li>
  );
}

export function FeedbackItem({ id, message, handled, from }: { id: string; message: string; handled: boolean; from: string }) {
  const [pending, start] = useSave();
  return (
    <li className={row}>
      <p className="whitespace-pre-wrap wrap-anywhere">{message}</p>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="muted wrap-anywhere">{from}</p>
        <button type="button" className={small} disabled={pending} onClick={() => start(() => setFeedbackHandled(id, !handled), { retry: true })}>
          {handled ? "Handled ✓ (reopen)" : "Mark as handled"}
        </button>
      </div>
    </li>
  );
}
