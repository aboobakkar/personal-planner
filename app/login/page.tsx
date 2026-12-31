import { connection } from "next/server";
import { ThemeToggle } from "@/components/theme";
import { LoginForm } from "./login-form";

export default async function LoginPage() {
  // The scripts carry a nonce that is new for every request, so this page cannot be prerendered.
  await connection();
  return (
    <main className="relative flex min-h-dvh items-center justify-center p-4">
      <div className="absolute top-3 right-3">
        <ThemeToggle />
      </div>
      <div className="card w-full max-w-sm">
        <div className="space-y-3">
          <h1 className="text-center font-serif text-2xl font-semibold">2027 Life Planner</h1>
          <LoginForm />
        </div>
      </div>
    </main>
  );
}
