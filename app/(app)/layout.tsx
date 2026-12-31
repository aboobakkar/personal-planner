import { DaySync } from "@/components/day-sync";
import { Nav } from "@/components/nav";
import { SceneMood } from "@/components/scene-mood";
import { HeaderThemeToggle } from "@/components/theme";
import { ACCOUNT_THEME_SCRIPTS } from "@/components/theme-script";
import { Toaster } from "@/components/toast";
import { getProfile } from "@/db/planner";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { theme, timeZone, year } = await getProfile();
  return (
    <>
      {/* The account's theme, before this page is painted. The device only remembers it for the next first paint. */}
      <script dangerouslySetInnerHTML={{ __html: ACCOUNT_THEME_SCRIPTS[theme] }} />
      <SceneMood />
      <Nav year={year} />
      <div className="lg:pl-62">
        <main className="relative mx-auto max-w-5xl px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-28 sm:px-6 lg:pb-10">
          <HeaderThemeToggle />
          {children}
        </main>
      </div>
      <Toaster />
      <DaySync timeZone={timeZone} />
    </>
  );
}
