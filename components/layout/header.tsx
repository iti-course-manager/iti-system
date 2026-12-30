"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { signOut, useSession } from "next-auth/react";
import { ChevronDown, LogOut, UserRound } from "lucide-react";
import { UserAvatar } from "@/components/ui/user-avatar";
import { CommandPalette } from "@/components/layout/command-palette";
import { GlobalSearch } from "@/components/layout/global-search";
import { MobileNav } from "@/components/layout/mobile-nav";
import { NotificationsBell } from "@/components/layout/notifications-bell";
import { useDashboardTitle } from "@/components/layout/dashboard-title-context";
import { roleLabel } from "@/components/layout/sidebar";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import type { UserRole } from "@/lib/types";

export function Header({
  title,
  name,
  role,
}: {
  title?: string;
  name?: string | null;
  role: string;
}) {
  const pathname = usePathname();
  const resolvedTitle = useDashboardTitle(pathname);
  const displayTitle = title ?? resolvedTitle;
  const { data } = useSession();
  const photo = data?.user?.image || null;
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setMenuOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  return (
    <header
      className="print:hidden sticky top-0 z-40 flex h-16 items-center justify-between gap-1 border-b border-[var(--border-subtle)] bg-[var(--panel)]/90 px-3 backdrop-blur-xl sm:px-6"
    >
      <div className="flex min-w-0 items-center gap-2 sm:gap-3">
        <MobileNav role={role as UserRole} name={name} />
        <span className="hidden h-7 w-1 shrink-0 rounded-full accent-glow-bar sm:block" />
        <div className="min-w-0">
          <h1 className="truncate text-[15px] font-bold tracking-tight text-[var(--text)] sm:text-[17px]">
            {displayTitle}
          </h1>
          <p className="hidden items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.16em] text-[var(--muted)] sm:flex">
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-400" />
            {roleLabel(role as UserRole)} workspace
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        <div className="hidden md:block">
          <GlobalSearch />
        </div>
        <CommandPalette role={role as UserRole} />
        <NotificationsBell />
        <ThemeToggle />

        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-label="Account menu"
            className="flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-white/[0.03] py-1 pl-1 pr-1 transition-colors hover:bg-white/[0.07] sm:pr-2.5"
          >
            <UserAvatar src={photo} name={name} size="sm" />
            <span className="hidden max-w-36 truncate text-[13px] font-semibold text-[var(--text)] sm:block">
              {name}
            </span>
            <ChevronDown className="hidden h-3.5 w-3.5 text-[var(--muted)] sm:block" aria-hidden="true" />
          </button>

          <AnimatePresence>
            {menuOpen ? (
              <motion.div
                role="menu"
                aria-label="Account"
                initial={reduceMotion ? { opacity: 1 } : { opacity: 0, scale: 0.96, y: -4 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: -4 }}
                transition={{ duration: 0.16, ease: "easeOut" }}
                style={{ transformOrigin: "top right" }}
                className="absolute right-0 top-full z-50 mt-2 w-60 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--panel)] shadow-2xl"
              >
                <div className="border-b border-[var(--border-subtle)] px-3 py-2.5">
                  <p className="truncate text-sm font-semibold text-[var(--text)]">{name || "Signed in"}</p>
                  <p className="truncate text-[11px] text-[var(--muted)]">{roleLabel(role as UserRole)}</p>
                </div>
                <Link
                  href="/profile"
                  role="menuitem"
                  onClick={() => setMenuOpen(false)}
                  className="flex min-h-[44px] items-center gap-2.5 px-3 text-sm text-[var(--text)] transition-colors hover:bg-white/[0.06]"
                >
                  <UserRound className="h-4 w-4" aria-hidden="true" /> Profile
                </Link>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => signOut({ callbackUrl: "/login" })}
                  className="flex min-h-[44px] w-full items-center gap-2.5 px-3 text-sm text-[var(--text)] transition-colors hover:bg-white/[0.06]"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" /> Sign out
                </button>
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>
      </div>
    </header>
  );
}