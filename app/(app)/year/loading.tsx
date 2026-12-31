import { CardSkeleton, PageSkeleton } from "@/components/skeleton";
import { PLANNER_YEAR } from "@/lib/config";

export default function Loading() {
  return (
    <PageSkeleton title={`${PLANNER_YEAR}`} subtitle="Counting…">
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
        {Array.from({ length: 12 }, (_, i) => (
          <CardSkeleton key={i} lines={2} />
        ))}
      </div>
    </PageSkeleton>
  );
}
