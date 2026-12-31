import { CardSkeleton, PageSkeleton, RecordsSkeleton } from "@/components/skeleton";

export default function Loading() {
  return (
    <PageSkeleton title="Journey" subtitle="How far you&apos;ve climbed">
      <div className="mb-8 space-y-4">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-[3fr_2fr]">
          <CardSkeleton lines={2} />
          <CardSkeleton lines={5} />
        </div>
        <CardSkeleton lines={5} />
      </div>
      <RecordsSkeleton />
    </PageSkeleton>
  );
}
