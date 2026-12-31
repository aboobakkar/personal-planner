import { TrailScene } from "@/components/scenery";
import { CardSkeleton } from "@/components/skeleton";

/** Same outline as TodayBoard, so the tasks appear where their placeholders were. */
export default function Loading() {
  return (
    <div className="space-y-4">
      <p role="status" className="sr-only">
        Loading Today…
      </p>
      <div aria-hidden className="space-y-4">
        <div>
          <div className="relative h-[340px] sm:h-80">
            <TrailScene percent={0} />
          </div>
          <div className="mt-3 h-[6.25rem] sm:hidden" />
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <CardSkeleton lines={3} />
          <CardSkeleton lines={3} />
        </div>
        <CardSkeleton lines={3} />
        <CardSkeleton lines={4} />
      </div>
    </div>
  );
}
