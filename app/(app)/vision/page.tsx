import { desc } from "drizzle-orm";
import { PageHeader } from "@/components/page-header";
import { Records } from "@/components/records";
import { getOptions } from "@/db/options";
import { asUser } from "@/db/planner";
import { visionItems } from "@/db/planner-schema";

export const metadata = { title: "Vision board · 2027 Life Planner" };

export default async function VisionPage() {
  const [rows, options] = await asUser((scope) =>
    Promise.all([scope.tx.select().from(visionItems).where(scope.mine(visionItems)).orderBy(desc(visionItems.id)), getOptions(scope)]),
  );
  return (
    <>
      <PageHeader title="Vision board" subtitle="The life you are building" />
      <Records resource="visionItems" options={options} rows={rows} layout="tiles" empty="Pin your first dream." />
    </>
  );
}
