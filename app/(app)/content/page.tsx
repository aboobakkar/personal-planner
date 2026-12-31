import { desc } from "drizzle-orm";
import { ContentBoard } from "@/components/content-board";
import { PageHeader } from "@/components/page-header";
import { getDb } from "@/db";
import { getOptions } from "@/db/options";
import { content } from "@/db/schema";

export const metadata = { title: "Content · 2027 Life Planner" };

export default async function ContentPage() {
  const db = await getDb();
  const rows = await db.select().from(content).orderBy(desc(content.id));
  const options = await getOptions();
  // Statuses since renamed or deleted keep their column while ideas still carry them.
  const statuses = [...new Set([...(options.content_status ?? []), ...rows.map((r) => r.status)])];

  return (
    <>
      <PageHeader title="Content" subtitle="Edit an idea to move it along the board" />
      <ContentBoard statuses={statuses} rows={rows} options={options} />
    </>
  );
}
