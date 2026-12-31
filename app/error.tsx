"use client";

/** For the pages outside the planner, and for the check of the session itself. */
export default function ErrorPage({ retry }: { retry: () => void }) {
  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <div className="card w-full max-w-sm space-y-3 text-center">
        <h1 className="font-serif text-2xl font-semibold">Something went wrong</h1>
        <p className="muted">Please try again in a moment.</p>
        <button className="btn w-full" onClick={() => retry()}>
          Try again
        </button>
      </div>
    </main>
  );
}
