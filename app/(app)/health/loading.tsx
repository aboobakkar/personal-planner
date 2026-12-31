import { CardSkeleton, PageSkeleton, RecordsSkeleton } from "@/components/skeleton";

export default function Loading() {
  return (
    <PageSkeleton title="Health" subtitle="Sleep, movement and daily habits">
      <CardSkeleton lines={5} className="mb-3" />
      <RecordsSkeleton />
    </PageSkeleton>
  );
}
