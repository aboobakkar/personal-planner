import { Nav } from "@/components/nav";
import { HeaderThemeToggle } from "@/components/theme";
import { Toaster } from "@/components/toast";
import { requireAuth } from "@/lib/auth";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await requireAuth();
  return (
    <>
      <Nav />
      <div className="lg:pl-62">
        <main className="relative mx-auto max-w-5xl px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-28 sm:px-6 lg:pb-10">
          <HeaderThemeToggle />
          {children}
        </main>
      </div>
      <Toaster />
    </>
  );
}
