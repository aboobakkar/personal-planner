"use client";

export default function ErrorPage({ retry }: { retry: () => void }) {
  return (
    <div className="card space-y-3">
      <p className="font-semibold">Something went wrong.</p>
      <p className="muted">Check that the database is reachable, then try again.</p>
      <button className="btn" onClick={() => retry()}>
        Try again
      </button>
    </div>
  );
}
