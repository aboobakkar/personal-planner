"use client";

import { BookOpen, CalendarDays, Flag, Grip, HeartPulse, Images, LogOut, Menu, Mountain, Settings, Sun, SquarePlay, Wallet, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { logout } from "@/app/actions";

const LINKS = [
  { href: "/", label: "Today", icon: Sun },
  { href: "/journey", label: "Journey", icon: Mountain },
  { href: "/goals", label: "Goals", icon: Flag },
  { href: "/content", label: "Content", icon: SquarePlay },
  { href: "/money", label: "Money", icon: Wallet },
  { href: "/health", label: "Health", icon: HeartPulse },
  { href: "/reset", label: "Reset", icon: BookOpen },
  { href: "/calendar", label: "Calendar", icon: CalendarDays },
  { href: "/year", label: "Year", icon: Grip },
  { href: "/vision", label: "Vision board", icon: Images },
  { href: "/settings", label: "Settings", icon: Settings },
];
const TABS = ["/", "/calendar", "/goals", "/health"];

function LinkList({ onNavigate }: { onNavigate?: () => void }) {
  const path = usePathname();
  return (
    <nav className="flex flex-col gap-1">
      {LINKS.map(({ href, label, icon: Icon }) => (
        <Link
          key={href}
          href={href}
          onClick={onNavigate}
          aria-current={path === href ? "page" : undefined}
          className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium hover:bg-white/50 aria-[current=page]:bg-moss aria-[current=page]:text-white dark:hover:bg-white/10 dark:aria-[current=page]:bg-moss-600"
        >
          <Icon className="size-5 shrink-0" />
          {label}
        </Link>
      ))}
      <form action={logout}>
        <button className="flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-xl px-3 text-sm font-medium text-slate-700 hover:bg-white/50 dark:text-slate-300 dark:hover:bg-white/10">
          <LogOut className="size-5" /> Lock
        </button>
      </form>
    </nav>
  );
}

export function Nav() {
  const path = usePathname();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open]);

  const tabClass =
    "flex min-w-0 flex-1 cursor-pointer flex-col items-center gap-0.5 py-2 text-[11px] font-medium text-slate-600 aria-[current=page]:font-bold aria-[current=page]:text-moss dark:text-slate-400 dark:aria-[current=page]:text-moss-300";

  return (
    <>
      <aside className="fixed inset-y-3 left-3 hidden w-56 overflow-y-auto rounded-3xl border border-white/40 bg-white/40 p-3 shadow-sm backdrop-blur-md lg:block dark:border-white/10 dark:bg-[#171a26]/55">
        <p className="mt-2 mb-5 px-3 font-serif text-4xl font-medium tracking-wide">2027</p>
        <LinkList />
      </aside>

      <nav className="fixed inset-x-0 bottom-0 z-30 flex border-t border-white/50 bg-white/75 px-1 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden dark:border-white/10 dark:bg-[#12131d]/80">
        {LINKS.filter((l) => TABS.includes(l.href)).map(({ href, label, icon: Icon }) => (
          <Link key={href} href={href} aria-current={path === href ? "page" : undefined} className={tabClass}>
            <Icon className="size-5" />
            {label}
          </Link>
        ))}
        <button type="button" onClick={() => setOpen(true)} aria-expanded={open} aria-current={TABS.includes(path) ? undefined : "page"} className={tabClass}>
          <Menu className="size-5" />
          More
        </button>
      </nav>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" aria-label="Close menu" className="absolute inset-0 bg-slate-900/40" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 right-0 w-72 max-w-[85%] overflow-y-auto bg-[#f6f1ec] p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl dark:bg-[#181a26]">
            <div className="mb-2 flex items-center justify-between">
              <p className="px-3 font-serif text-xl font-semibold">Menu</p>
              <button type="button" aria-label="Close menu" className="icon-btn" onClick={() => setOpen(false)}>
                <X className="size-5" />
              </button>
            </div>
            <LinkList onNavigate={() => setOpen(false)} />
          </div>
        </div>
      )}
    </>
  );
}
