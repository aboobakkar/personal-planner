"use client";

import { BookOpen, CalendarDays, HeartPulse, Home, Images, LogOut, Menu, Mountain, PenSquare, RotateCcw, Sparkles, Target, Wallet, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { logout } from "@/app/actions";

const LINKS = [
  { href: "/", label: "Today", icon: Home },
  { href: "/journey", label: "Journey", icon: BookOpen },
  { href: "/goals", label: "Goals", icon: Target },
  { href: "/content", label: "Content", icon: PenSquare },
  { href: "/money", label: "Money", icon: Wallet },
  { href: "/health", label: "Health", icon: HeartPulse },
  { href: "/reset", label: "Reset", icon: RotateCcw },
  { href: "/calendar", label: "Calendar", icon: CalendarDays },
  { href: "/year", label: "Year", icon: Sparkles },
  { href: "/vision", label: "Vision board", icon: Images },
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
          className="flex min-h-11 items-center gap-3 rounded-2xl px-3 text-sm font-medium hover:bg-violet-100/70 aria-[current=page]:bg-violet-600 aria-[current=page]:text-white dark:hover:bg-white/10"
        >
          <Icon className="size-5 shrink-0" />
          {label}
        </Link>
      ))}
      <form action={logout}>
        <button className="flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-2xl px-3 text-sm font-medium text-slate-500 hover:bg-violet-100/70 dark:text-slate-400 dark:hover:bg-white/10">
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
    "flex min-w-0 flex-1 cursor-pointer flex-col items-center gap-0.5 py-2 text-[11px] font-medium text-slate-500 aria-[current=page]:text-violet-700 dark:text-slate-400 dark:aria-[current=page]:text-violet-300";

  return (
    <>
      <aside className="fixed inset-y-0 left-0 hidden w-60 overflow-y-auto border-r border-white/70 bg-white/60 p-4 backdrop-blur-xl lg:block dark:border-white/10 dark:bg-white/5">
        <p className="mb-4 flex items-center gap-2 px-3 text-lg font-bold">
          <Mountain className="size-5 text-violet-600" /> 2027 Planner
        </p>
        <LinkList />
      </aside>

      <nav className="fixed inset-x-0 bottom-0 z-30 flex border-t border-slate-200/70 bg-white/85 px-1 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden dark:border-white/10 dark:bg-slate-950/85">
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
          <div className="absolute inset-y-0 right-0 w-72 max-w-[85%] overflow-y-auto bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl dark:bg-slate-900">
            <div className="mb-2 flex items-center justify-between">
              <p className="px-3 text-lg font-bold">Menu</p>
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
