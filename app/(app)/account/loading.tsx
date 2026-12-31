import { CardSkeleton, PageSkeleton } from "@/components/skeleton";

export default function Loading() {
  return (
    <PageSkeleton title="Account" subtitle="Your devices, your data and your feedback">
      <div className="grid grid-cols-1 items-start gap-3 md:grid-cols-2">
        {[0, 1, 2, 3].map((i) => (
          <CardSkeleton key={i} lines={3} />
        ))}
      </div>
    </PageSkeleton>
  );
}
