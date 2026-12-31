import { PageSkeleton, RecordsSkeleton } from "@/components/skeleton";

export default function Loading() {
  return (
    <PageSkeleton title="Goals" subtitle="Counting…">
      <RecordsSkeleton lines={3} />
    </PageSkeleton>
  );
}
