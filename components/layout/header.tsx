"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { signOut, useSession } from "next-auth/react";
import { ChevronDown, LogOut, UserRound } from "lucide-react";
import { UserAvatar } from "@/components/ui/user-avatar";
import { GlobalSearch } from "@/components/layout/global-search";
import { MobileNav } from "@/components/layout/mobile-nav";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import type { UserRole } from "@/lib/types";

export function Header({
  title,
  name,
  role,
}: {
  title: string;
  name?: string | null;
  role: string;
}) {
  const { data } = useSession();
  const photo = data?.user?.image || null;
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Profile dropdown: click-outside + Escape to close.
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
    <motion.header
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
      className="sticky top-0 z-30 flex h-16 items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[color-mix(in_srgb,var(--bg)_88%,transparent)] px-3 backdrop-blur-md sm:px-6"
    >
      <div className="flex min-w-0 items-center gap-2 sm:gap-3">
        <MobileNav role={role as UserRole} name={name} />
        <span className="hidden h-7 w-1 shrink-0 rounded-full accent-glow-bar sm:block" />
        <div className="min-w-0">
          <h1 className="truncate text-[15px] font-bold tracking-tight text-[var(--text)] sm:text-[17px]">
            {title}
          </h1>
          <p className="hidden text-[11px] font-medium uppercase tracking-[0.16em] text-[var(--muted)] sm:block">
            {role} workspace
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
        <div className="hidden md:block">
          <GlobalSearch />
        </div>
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

          {menuOpen ? (
            <div
              role="menu"
              aria-label="Account"
              className="absolute right-0 top-full z-50 mt-2 w-60 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--panel)] shadow-xl"
            >
              <div className="border-b border-[var(--border-subtle)] px-3 py-2.5">
                <p className="truncate text-sm font-semibold text-[var(--text)]">{name || "Signed in"}</p>
                <p className="truncate text-[11px] capitalize text-[var(--muted)]">{role}</p>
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
            </div>
          ) : null}
        </div>
      </div>
    </motion.header>
  );
}
