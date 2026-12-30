import { Banner } from "@/components/banner";
import { ThemeToggle } from "@/components/theme";
import { LoginForm } from "./login-form";

export default function LoginPage() {
  return (
    <main className="relative flex min-h-dvh items-center justify-center p-4">
      <div className="absolute top-3 right-3">
        <ThemeToggle />
      </div>
      <div className="card w-full max-w-sm overflow-hidden p-0 sm:p-0">
        <Banner />
        <div className="space-y-3 p-5">
          <h1 className="text-center text-xl font-bold">2027 Life Planner</h1>
          <LoginForm />
        </div>
      </div>
    </main>
  );
}
