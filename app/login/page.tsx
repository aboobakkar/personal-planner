import Link from "next/link";
import { redirect } from "next/navigation";
import { DaySync } from "@/components/day-sync";
import { ForgetPlanner } from "@/components/forget-pages";
import { GoogleButton } from "@/components/google-button";
import { ThemeToggle } from "@/components/theme";
import { currentUser } from "@/lib/auth";

/** The same answer for every refusal, so that nobody can find out who was invited. */
const refusal = (error: string) =>
  error === "access_denied" ? "Sign-in was cancelled." : "We could not sign you in. The planner is by invitation only: use the Google account your invite was sent to.";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string | string[]; deleted?: string }> }) {
  if (await currentUser()) redirect("/");
  const { error, deleted } = await searchParams;
  return (
    <main className="relative flex min-h-dvh items-center justify-center p-4">
      <div className="absolute top-3 right-3">
        <ThemeToggle />
      </div>
      <div className="card w-full max-w-sm">
        <div className="space-y-3">
          <h1 className="text-center font-serif text-2xl font-semibold">Life Planner</h1>
          {deleted && (
            <p role="status" className="muted text-center">
              Your account and everything in it has been deleted.
            </p>
          )}
          <GoogleButton error={error ? refusal(String(error)) : undefined} />
          <p className="text-center">
            <Link href="/privacy" className="muted underline">
              What is stored about you
            </Link>
          </p>
        </div>
      </div>
      <DaySync />
      <ForgetPlanner />
    </main>
  );
}
