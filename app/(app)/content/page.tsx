import { desc } from "drizzle-orm";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { Records } from "@/components/records";
import { getDb } from "@/db";
import { content } from "@/db/schema";
import { RESOURCES } from "@/lib/resources";

export const metadata = { title: "Content · 2027 Life Planner" };

export default async function ContentPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status } = await searchParams;
  const db = await getDb();
  const rows = await db.select().from(content).orderBy(desc(content.id));
  const statuses = RESOURCES.content.fields.find((f) => f.name === "status")!.options!;
  const active = statuses.includes(status ?? "") ? status! : "";
  const chip = "inline-flex min-h-10 items-center rounded-full px-3 text-sm font-medium";

  return (
    <>
      <PageHeader title="Content" subtitle="Ideas, drafts and what's published" />
      <nav className="mb-3 flex flex-wrap gap-2" aria-label="Filter by status">
        {["", ...statuses].map((s) => (
          <Link
            key={s}
            href={s ? `/content?status=${s}` : "/content"}
            className={`${chip} ${active === s ? "bg-violet-600 text-white" : "bg-white/70 dark:bg-white/10"}`}
          >
            {s || "All"} ({s ? rows.filter((r) => r.status === s).length : rows.length})
          </Link>
        ))}
      </nav>
      <Records resource="content" rows={active ? rows.filter((r) => r.status === active) : rows} empty="Capture your next idea." />
    </>
  );
}
