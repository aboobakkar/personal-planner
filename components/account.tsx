"use client";

import { useState } from "react";
import { deleteAccount, endOtherSessions, sendFeedback } from "@/app/account-actions";
import { GoogleButton } from "./google-button";
import { useSave } from "./use-save";

export function EndOtherSessions() {
  const [pending, start] = useSave();
  return (
    <button type="button" className="btn btn-soft" disabled={pending} onClick={() => start(endOtherSessions, { retry: true })}>
      Sign out all other devices
    </button>
  );
}

const Problem = ({ text }: { text: string }) =>
  text && (
    <p role="alert" className="text-sm text-rose-800 dark:text-rose-200">
      {text}
    </p>
  );

export function FeedbackForm() {
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [pending, start] = useSave();
  return (
    <section className="card" aria-label="Feedback">
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const result = await sendFeedback(message);
            setError(result.error ?? "");
            setSent(!result.error);
            if (!result.error) setMessage("");
          });
        }}
      >
        <div>
          <h2 className="card-title">Feedback</h2>
          <p className="muted">Something broken or missing? The owner of this planner reads it, with your name and address.</p>
        </div>
        <textarea
          value={message}
          onChange={(e) => {
            setMessage(e.target.value);
            setSent(false);
          }}
          required
          maxLength={2000}
          rows={4}
          aria-label="Your feedback"
          className="input"
        />
        <Problem text={error} />
        <div className="flex items-center gap-3">
          <button className="btn" disabled={pending}>
            Send
          </button>
          <p role="status" className="muted">
            {sent && "Thank you. It has been sent."}
          </p>
        </div>
      </form>
    </section>
  );
}

export function DeleteAccount({ email, owner, recentlySignedIn }: { email: string; owner: boolean; recentlySignedIn: boolean }) {
  const [typed, setTyped] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useSave();
  return (
    <section className="card space-y-3" aria-label="Delete account">
      <div>
        <h2 className="card-title">Delete account</h2>
        <p className="muted">
          {owner ? "The owner's account cannot be deleted here, because nobody could manage the planner any more." : "Removes your account and everything in it, at once and for good. Download your data first if you want to keep it."}
        </p>
      </div>
      {!owner && !recentlySignedIn && (
        <>
          <p className="muted">To make sure it is you, sign in again first.</p>
          <GoogleButton label="Sign in again to delete" callbackURL="/account" />
        </>
      )}
      {!owner && recentlySignedIn && (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => setError((await deleteAccount(typed))?.error ?? ""));
          }}
        >
          <label className="block">
            <span className="mb-1 block text-xs font-medium wrap-anywhere text-slate-700 dark:text-slate-300">Type {email} to confirm</span>
            <input value={typed} onChange={(e) => setTyped(e.target.value)} required autoComplete="off" autoCapitalize="none" spellCheck={false} className="input" />
          </label>
          <Problem text={error} />
          <button className="btn bg-rose-800 hover:bg-rose-900 dark:bg-rose-800 dark:hover:bg-rose-700" disabled={pending}>
            Delete my account
          </button>
        </form>
      )}
    </section>
  );
}
