"use client";

import { useEffect, useState } from "react";

const GoogleLogo = () => (
  <svg viewBox="0 0 48 48" className="size-5" aria-hidden>
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </svg>
);

/** Goes to Google and comes back to `callbackURL`, a page of this site. */
export function GoogleButton({ error, label = "Sign in with Google", callbackURL = "/" }: { error?: string; label?: string; callbackURL?: string }) {
  const [problem, setProblem] = useState(error);
  const [pending, setPending] = useState(false);

  // Coming back from Google with the Back button can show this page as it was left.
  useEffect(() => {
    const reset = () => setPending(false);
    addEventListener("pageshow", reset);
    return () => removeEventListener("pageshow", reset);
  }, []);

  async function signIn() {
    setPending(true);
    setProblem(undefined);
    try {
      const response = await fetch("/api/auth/sign-in/social", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: "google", callbackURL }),
      });
      if (response.status === 429) throw new Error("Too many attempts. Wait a minute, then try again.");
      const { url } = response.ok ? ((await response.json()) as { url?: string }) : {};
      if (!url) throw new Error("Sign-in is not available right now. Please try again later.");
      location.assign(url);
    } catch (reason) {
      setPending(false);
      setProblem(navigator.onLine ? (reason as Error).message : "You are offline. Connect to the internet, then try again.");
    }
  }

  return (
    <div className="space-y-3">
      <button type="button" onClick={signIn} disabled={pending} className="btn w-full gap-3 border border-slate-400 bg-white text-slate-800 hover:bg-slate-50 dark:bg-white dark:hover:bg-slate-100">
        <GoogleLogo />
        {pending ? "Opening Google…" : label}
      </button>
      {problem && (
        <p role="alert" className="text-center text-sm text-rose-800 dark:text-rose-200">
          {problem}
        </p>
      )}
    </div>
  );
}
