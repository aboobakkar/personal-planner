import { PageHeader } from "./page-header";

const bar = "rounded-full bg-moss/15 dark:bg-white/15";

/** A placeholder card with roughly the height of what will replace it. */
export function CardSkeleton({ lines = 2, className = "" }: { lines?: number; className?: string }) {
  return (
    <div className={`card animate-pulse space-y-3 ${className}`}>
      <div className={`h-5 w-2/5 ${bar}`} />
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className={`h-4 ${i % 2 ? "w-3/5" : "w-4/5"} ${bar}`} />
      ))}
    </div>
  );
}

/** The real title over placeholder cards, so only the cards change when the data arrives. */
export function PageSkeleton({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <>
      <PageHeader title={title} subtitle={subtitle} />
      <p role="status" className="sr-only">
        Loading {title}…
      </p>
      <div aria-hidden>{children}</div>
    </>
  );
}

/** Stands in for the month arrows. */
export const SwitcherSkeleton = () => <div className="mb-3 h-11" />;

/** The "Add" button and a few records. */
export function RecordsSkeleton({ count = 3, lines = 1 }: { count?: number; lines?: number }) {
  return (
    <div className="space-y-4">
      <div className={`h-11 w-full animate-pulse sm:w-40 ${bar}`} />
      {Array.from({ length: count }, (_, i) => (
        <CardSkeleton key={i} lines={lines} />
      ))}
    </div>
  );
}
