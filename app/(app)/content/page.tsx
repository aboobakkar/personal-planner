import { desc } from "drizzle-orm";
import { ContentBoard } from "@/components/content-board";
import { PageHeader } from "@/components/page-header";
import { getOptions } from "@/db/options";
import { asUser } from "@/db/planner";
import { content } from "@/db/planner-schema";

export const metadata = { title: "Content · 2027 Life Planner" };

export default async function ContentPage() {
  const [rows, options] = await asUser((scope) =>
    Promise.all([scope.tx.select().from(content).where(scope.mine(content)).orderBy(desc(content.id)), getOptions(scope)]),
  );
  // Statuses since renamed or deleted keep their column while ideas still carry them.
  const statuses = [...new Set([...(options.content_status ?? []), ...rows.map((r) => r.status)])];

  return (
    <>
      <PageHeader title="Content" subtitle="Edit an idea to move it along the board" />
      <ContentBoard statuses={statuses} rows={rows} options={options} />
    </>
  );
}
