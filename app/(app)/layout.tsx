import { DaySync } from "@/components/day-sync";
import { RememberPlanner } from "@/components/forget-pages";
import { Nav } from "@/components/nav";
import { SceneMood } from "@/components/scene-mood";
import { HeaderThemeToggle } from "@/components/theme";
import { ACCOUNT_THEME_SCRIPTS } from "@/components/theme-script";
import { Toaster } from "@/components/toast";
import { getProfile } from "@/db/planner";
import { requireUser } from "@/lib/auth";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { theme, timeZone, year } = await getProfile();
  const { role } = await requireUser();
  return (
    <>
      {/* The account's theme, before this page is painted. The device only remembers it for the next first paint. */}
      <script dangerouslySetInnerHTML={{ __html: ACCOUNT_THEME_SCRIPTS[theme] }} />
      <SceneMood />
      <Nav year={year} owner={role === "owner"} />
      <div className="lg:pl-62">
        <main className="relative mx-auto max-w-5xl px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-28 sm:px-6 lg:pb-10">
          <HeaderThemeToggle />
          {children}
        </main>
      </div>
      <Toaster />
      <DaySync timeZone={timeZone} />
      <RememberPlanner />
    </>
  );
}
