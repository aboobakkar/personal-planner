import { CardSkeleton, PageSkeleton } from "@/components/skeleton";

export default function Loading() {
  return (
    <PageSkeleton title="Settings" subtitle="Your preferences and dropdown lists">
      <div className="grid grid-cols-1 items-start gap-3 md:grid-cols-2">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <CardSkeleton key={i} lines={6} />
        ))}
      </div>
    </PageSkeleton>
  );
}
