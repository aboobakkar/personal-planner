"use client";

import { useActionState } from "react";
import { login } from "@/app/actions";

export function LoginForm() {
  const [state, action, pending] = useActionState(login, {});
  return (
    <form action={action} className="space-y-3">
      <input name="password" type="password" required autoFocus autoComplete="current-password" placeholder="PIN or password" aria-label="PIN or password" className="input text-center" />
      <button className="btn w-full" disabled={pending}>
        {pending ? "Checking…" : "Unlock"}
      </button>
      {state.error && (
        <p role="alert" className="text-center text-sm text-rose-800 dark:text-rose-200">
          {state.error}
        </p>
      )}
    </form>
  );
}
