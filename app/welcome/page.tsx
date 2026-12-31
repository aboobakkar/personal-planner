import { ThemeToggle } from "@/components/theme";
import { requireUser } from "@/lib/auth";
import { logout } from "../session-actions";

export const metadata = { title: "Welcome · 2027 Life Planner" };

/** Where people land until the planner shows each user their own data (step 6 of the multi-user plan). */
export default async function WelcomePage() {
  const { name, email } = await requireUser();
  return (
    <main className="relative flex min-h-dvh items-center justify-center p-4">
      <div className="absolute top-3 right-3">
        <ThemeToggle />
      </div>
      <div className="card w-full max-w-sm space-y-3 text-center">
        <h1 className="font-serif text-2xl font-semibold break-words">Welcome, {name}</h1>
        <p className="muted break-words">You are signed in as {email}.</p>
        <p className="muted">Your planner is still being prepared. It will open here soon.</p>
        <form action={logout}>
          <button className="btn btn-soft w-full">Sign out</button>
        </form>
      </div>
    </main>
  );
}
