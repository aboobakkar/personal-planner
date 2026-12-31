import { PageHeader } from "@/components/page-header";
import { OptionList, Preferences } from "@/components/settings";
import { getOptionRows } from "@/db/options";
import { asUser } from "@/db/planner";
import { OPTION_GROUPS, type OptionGroup } from "@/lib/options";

export const metadata = { title: "Settings · 2027 Life Planner" };

export default async function SettingsPage() {
  const { profile, options } = await asUser(async (scope) => ({ profile: scope.profile, options: await getOptionRows(scope) }));

  return (
    <>
      <PageHeader title="Settings" subtitle="Your preferences and dropdown lists" />
      <div className="grid grid-cols-1 items-start gap-3 md:grid-cols-2">
        <Preferences name={profile.name} word={profile.word} year={profile.year} />
        {(Object.keys(OPTION_GROUPS) as OptionGroup[]).map((group) => (
          <OptionList key={group} group={group} options={options.filter((o) => o.groupKey === group).map((o) => ({ id: o.id, label: o.label }))} />
        ))}
      </div>
    </>
  );
}
