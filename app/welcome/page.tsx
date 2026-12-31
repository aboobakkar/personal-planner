import { redirect } from "next/navigation";
import { DaySync } from "@/components/day-sync";
import { ThemeToggle } from "@/components/theme";
import { ACCOUNT_THEME_SCRIPTS } from "@/components/theme-script";
import { Toaster } from "@/components/toast";
import { WelcomeForm } from "@/components/welcome-form";
import { getProfile } from "@/db/planner";

export const metadata = { title: "Welcome · Life Planner" };

/** Shown once, before the first visit to Today. */
export default async function WelcomePage() {
  const profile = await getProfile();
  if (profile.onboarded) redirect("/");
  const { name, year, today, currency, timeZone, theme } = profile;
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: ACCOUNT_THEME_SCRIPTS[theme] }} />
      <main className="relative mx-auto max-w-2xl px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-10 sm:px-6">
        <div className="mb-4 flex justify-end">
          <ThemeToggle account />
        </div>
        <header className="card mb-3">
          <h1 className="font-serif text-2xl font-semibold tracking-tight wrap-anywhere sm:text-3xl">Welcome, {name}</h1>
          <p className="muted">A few choices to make this planner yours. You can change all of them later.</p>
        </header>
        <WelcomeForm profile={{ name, year, today, currency, timeZone }} />
      </main>
      <Toaster />
      <DaySync timeZone={timeZone} />
    </>
  );
}
