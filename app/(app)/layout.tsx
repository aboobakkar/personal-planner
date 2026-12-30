import { Nav } from "@/components/nav";
import { ThemeToggle } from "@/components/theme";
import { requireAuth } from "@/lib/auth";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await requireAuth();
  return (
    <>
      <Nav />
      <div className="lg:pl-60">
        <main className="relative mx-auto max-w-5xl px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-28 sm:px-6 lg:pb-10">
          <div className="absolute top-[max(1.25rem,env(safe-area-inset-top))] right-6 z-10 sm:right-8">
            <ThemeToggle />
          </div>
          {children}
        </main>
      </div>
    </>
  );
}
