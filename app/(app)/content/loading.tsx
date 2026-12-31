import { CardSkeleton, PageSkeleton } from "@/components/skeleton";

export default function Loading() {
  return (
    <PageSkeleton title="Content" subtitle="Edit an idea to move it along the board">
      <div className="flex gap-4 overflow-hidden">
        {[0, 1, 2, 3].map((i) => (
          <CardSkeleton key={i} lines={4} className="w-64 shrink-0 md:w-auto md:flex-1" />
        ))}
      </div>
    </PageSkeleton>
  );
}
