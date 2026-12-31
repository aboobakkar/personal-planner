import { CardSkeleton, PageSkeleton, SwitcherSkeleton } from "@/components/skeleton";

export default function Loading() {
  return (
    <PageSkeleton title="Monthly reset" subtitle="Look back, then begin again">
      <SwitcherSkeleton />
      <CardSkeleton lines={0} className="mb-3" />
      <CardSkeleton lines={14} />
    </PageSkeleton>
  );
}
