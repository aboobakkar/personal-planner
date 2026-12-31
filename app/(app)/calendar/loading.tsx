import { CardSkeleton, PageSkeleton, RecordsSkeleton, SwitcherSkeleton } from "@/components/skeleton";

export default function Loading() {
  return (
    <PageSkeleton title="Calendar" subtitle="Events and to-dos by day">
      <SwitcherSkeleton />
      <CardSkeleton lines={0} className="mb-3 h-[21.5rem] sm:h-[29rem]" />
      <RecordsSkeleton count={1} />
    </PageSkeleton>
  );
}
