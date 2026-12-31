import { desc } from "drizzle-orm";
import { PageHeader } from "@/components/page-header";
import { Records } from "@/components/records";
import { getDb } from "@/db";
import { getOptions } from "@/db/options";
import { visionItems } from "@/db/schema";

export const metadata = { title: "Vision board · 2027 Life Planner" };

export default async function VisionPage() {
  const db = await getDb();
  const rows = await db.select().from(visionItems).orderBy(desc(visionItems.id));
  return (
    <>
      <PageHeader title="Vision board" subtitle="The life you are building" />
      <Records resource="visionItems" options={await getOptions()} rows={rows} layout="tiles" empty="Pin your first dream." />
    </>
  );
}
