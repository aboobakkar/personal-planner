"use client";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <div className="card space-y-3">
      <p className="font-semibold">Something went wrong.</p>
      <p className="muted">Check that the database is reachable, then try again.</p>
      <button className="btn" onClick={reset}>
        Try again
      </button>
    </div>
  );
}
