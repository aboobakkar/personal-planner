import { inArray } from "drizzle-orm";
import { PageHeader } from "@/components/page-header";
import { OptionList, Preferences } from "@/components/settings";
import { getDb } from "@/db";
import { getOptionRows } from "@/db/options";
import { settings } from "@/db/schema";
import { defaultName, PLANNER_YEAR } from "@/lib/config";
import { OPTION_GROUPS, type OptionGroup } from "@/lib/options";

export const metadata = { title: "Settings · 2027 Life Planner" };

export default async function SettingsPage() {
  const db = await getDb();
  const [saved, options] = await Promise.all([db.select().from(settings).where(inArray(settings.key, ["name", "word"])), getOptionRows()]);
  const value = (key: string) => saved.find((s) => s.key === key)?.value;

  return (
    <>
      <PageHeader title="Settings" subtitle="Your preferences and dropdown lists" />
      <div className="grid grid-cols-1 items-start gap-3 md:grid-cols-2">
        <Preferences name={value("name") ?? defaultName()} word={value("word") ?? "Optimistic"} year={PLANNER_YEAR} />
        {(Object.keys(OPTION_GROUPS) as OptionGroup[]).map((group) => (
          <OptionList key={group} group={group} options={options.filter((o) => o.groupKey === group).map((o) => ({ id: o.id, label: o.label }))} />
        ))}
      </div>
    </>
  );
}
