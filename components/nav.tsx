"use client";

import { BookOpen, CalendarDays, Flag, Grip, HeartPulse, Images, LogOut, Menu, Mountain, Settings, ShieldCheck, Sun, SquarePlay, UserRound, Wallet, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { logout } from "@/app/session-actions";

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
  { href: "/account", label: "Account", icon: UserRound },
];
const OWNER_LINKS = [...LINKS, { href: "/admin", label: "Admin", icon: ShieldCheck }];
const TABS = ["/", "/calendar", "/goals", "/health"];

function LinkList({ owner, onNavigate }: { owner: boolean; onNavigate?: () => void }) {
  const path = usePathname();
  return (
    <nav className="flex flex-col gap-1" aria-label="All pages">
      {(owner ? OWNER_LINKS : LINKS).map(({ href, label, icon: Icon }) => (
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
          <LogOut className="size-5" /> Sign out
        </button>
      </form>
    </nav>
  );
}

/** `owner` only decides whether the link to the admin page is shown. The page checks for itself. */
export function Nav({ year, owner }: { year: number; owner: boolean }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDialogElement>(null);

  // A modal <dialog> keeps focus inside, closes on Escape, blocks the page behind it and returns focus to "More".
  useEffect(() => {
    if (!open) return;
    menu.current?.showModal();
    document.body.style.overflow = "hidden";
    return () => void (document.body.style.overflow = "");
  }, [open]);
  const close = () => menu.current?.close();

  const tabClass =
    "flex min-w-0 flex-1 cursor-pointer flex-col items-center gap-0.5 py-2 text-[11px] font-medium text-slate-700 aria-[current=page]:font-bold aria-[current=page]:text-moss dark:text-slate-300 dark:aria-[current=page]:text-moss-300";

  return (
    <>
      <aside className="fixed inset-y-3 left-3 hidden w-56 overflow-y-auto rounded-3xl glass p-3 lg:block">
        <p className="mt-2 mb-5 px-3 font-serif text-4xl font-medium tracking-wide">{year}</p>
        <LinkList owner={owner} />
      </aside>

      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 flex border-t border-(--surface-border) bg-[#fdfbfa] px-1 pb-[env(safe-area-inset-bottom)] lg:hidden dark:bg-[#12131d]">
        {LINKS.filter((l) => TABS.includes(l.href)).map(({ href, label, icon: Icon }) => (
          <Link key={href} href={href} aria-current={path === href ? "page" : undefined} className={tabClass}>
            <Icon className="size-5" />
            {label}
          </Link>
        ))}
        <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-expanded={open} aria-current={TABS.includes(path) ? undefined : "page"} className={tabClass}>
          <Menu className="size-5" />
          More
        </button>
      </nav>

      <dialog
        ref={menu}
        aria-label="Menu"
        onClose={() => setOpen(false)}
        onClick={(e) => e.target === e.currentTarget && close()}
        className="m-0 ml-auto h-dvh max-h-none w-72 max-w-[85%] overflow-y-auto bg-[#f6f1ec] text-inherit shadow-2xl backdrop:bg-slate-900/40 dark:bg-[#181a26]"
      >
        <div className="min-h-full p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="mb-2 flex items-center justify-between">
            <p className="px-3 font-serif text-xl font-semibold">Menu</p>
            <button type="button" aria-label="Close menu" className="icon-btn" onClick={close}>
              <X className="size-5" />
            </button>
          </div>
          <LinkList owner={owner} onNavigate={close} />
        </div>
      </dialog>
    </>
  );
}
