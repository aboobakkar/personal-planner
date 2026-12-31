import { desc } from "drizzle-orm";
import { PageHeader } from "@/components/page-header";
import { Records } from "@/components/records";
import { getDb } from "@/db";
import { getOptions } from "@/db/options";
import { journal } from "@/db/schema";
import { getToday } from "@/lib/config";

export const metadata = { title: "Journey · 2027 Life Planner" };

export default async function JourneyPage() {
  const db = await getDb();
  const rows = await db.select().from(journal).orderBy(desc(journal.date), desc(journal.id)).limit(300);
  return (
    <>
      <PageHeader title="Journey" subtitle="Moments and memories along the way" />
      <Records resource="journal" options={await getOptions()} rows={rows} defaults={{ date: await getToday() }} empty="Your story starts with the first entry." />
    </>
  );
}
