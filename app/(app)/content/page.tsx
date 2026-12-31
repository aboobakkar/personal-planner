import { desc } from "drizzle-orm";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { Records } from "@/components/records";
import { getDb } from "@/db";
import { getOptions } from "@/db/options";
import { content } from "@/db/schema";

export const metadata = { title: "Content · 2027 Life Planner" };

export default async function ContentPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status } = await searchParams;
  const db = await getDb();
  const rows = await db.select().from(content).orderBy(desc(content.id));
  const options = await getOptions();
  // Statuses since renamed or deleted keep their filter while ideas still carry them.
  const statuses = [...new Set([...(options.content_status ?? []), ...rows.map((r) => r.status)])];
  const active = statuses.includes(status ?? "") ? status! : "";
  const chip = "inline-flex min-h-10 items-center rounded-full px-3 text-sm font-medium";

  return (
    <>
      <PageHeader title="Content" subtitle="Ideas, drafts and what's published" />
      <nav className="mb-3 flex flex-wrap gap-2" aria-label="Filter by status">
        {["", ...statuses].map((s) => (
          <Link
            key={s}
            href={s ? `/content?status=${encodeURIComponent(s)}` : "/content"}
            className={`${chip} ${active === s ? "bg-moss text-white dark:bg-moss-600" : "glass"}`}
          >
            {s || "All"} ({s ? rows.filter((r) => r.status === s).length : rows.length})
          </Link>
        ))}
      </nav>
      <Records resource="content" options={options} rows={active ? rows.filter((r) => r.status === active) : rows} empty="Capture your next idea." />
    </>
  );
}
