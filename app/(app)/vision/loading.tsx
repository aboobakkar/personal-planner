import { CardSkeleton, PageSkeleton } from "@/components/skeleton";

export default function Loading() {
  return (
    <PageSkeleton title="Vision board" subtitle="The life you are building">
      <div className="mt-15 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <CardSkeleton key={i} lines={1} className="h-60" />
        ))}
      </div>
    </PageSkeleton>
  );
}
