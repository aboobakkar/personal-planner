import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { addMonths, monthName } from "@/lib/dates";

export function MonthSwitcher({ month, path }: { month: string; path: string }) {
  return (
    <div className="glass mb-3 flex items-center rounded-2xl px-1 justify-between gap-2">
      <Link href={`${path}?month=${addMonths(month, -1)}`} className="icon-btn" aria-label="Previous month">
        <ChevronLeft className="size-5" />
      </Link>
      <h2 className="font-serif text-lg font-semibold">{monthName(month)}</h2>
      <Link href={`${path}?month=${addMonths(month, 1)}`} className="icon-btn" aria-label="Next month">
        <ChevronRight className="size-5" />
      </Link>
    </div>
  );
}
