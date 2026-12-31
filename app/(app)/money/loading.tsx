import { CardSkeleton, PageSkeleton, RecordsSkeleton, SwitcherSkeleton } from "@/components/skeleton";

export default function Loading() {
  return (
    <PageSkeleton title="Money" subtitle="Income, spending and savings">
      <SwitcherSkeleton />
      <div className="mb-3 grid grid-cols-2 gap-3 md:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <CardSkeleton key={i} lines={1} />
        ))}
      </div>
      <RecordsSkeleton />
    </PageSkeleton>
  );
}
