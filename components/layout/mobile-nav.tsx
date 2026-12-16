"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogOut, Menu, X } from "lucide-react";
import { signOut } from "next-auth/react";
import { navLinksForRole, roleLabel } from "@/components/layout/sidebar";
import { APP_NAME } from "@/lib/constants";
import type { UserRole } from "@/lib/types";

function isActiveLink(pathname: string, href: string): boolean {
  return (
    pathname === href ||
    (href !== "/admin" && href !== "/coordinator" && pathname.startsWith(href))
  );
}

/**
 * Mobile navigation: left off-canvas drawer + backdrop.
 * Only rendered below md (desktop uses components/layout/sidebar.tsx).
 * Closes on backdrop click, Escape, or navigation.
 */
export function MobileNav({ role, name }: { role: UserRole; name?: string | null }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const links = navLinksForRole(role);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open navigation menu"
        aria-expanded={open}
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-white/[0.04] text-[var(--text)] transition-colors hover:bg-white/[0.08] active:scale-95 md:hidden"
      >
        <Menu className="h-5 w-5" aria-hidden="true" />
      </button>

      {open ? (
        <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Navigation menu">
          {/* Backdrop: click to close */}
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={() => setOpen(false)}
            className="animate-fade-in absolute inset-0 cursor-default bg-black/60 backdrop-blur-sm"
            tabIndex={-1}
          />

          {/* Drawer: slides in from the left */}
          <div className="animate-drawer-in absolute inset-y-0 left-0 flex w-[84%] max-w-xs flex-col border-r border-[var(--border-subtle)] bg-[var(--bg)] shadow-2xl">
            <div className="flex h-16 items-center justify-between border-b border-[var(--border-subtle)] px-4">
              <div className="flex min-w-0 items-center gap-3">
                <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/5 p-1 ring-1 ring-white/10">
                  <Image src="/ITI_icon.png" alt="ITI" width={32} height={32} className="h-8 w-8 object-contain" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold tracking-wide text-[var(--text)]">{APP_NAME}</p>
                  <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-itiAccent/90">
                    {roleLabel(role)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close navigation menu"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-white/[0.04] text-[var(--text)] transition-colors hover:bg-white/[0.08] active:scale-95"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto px-3 py-3" aria-label="Mobile">
              {links
                .filter((l) => !("systemAdminOnly" in l && l.systemAdminOnly) || role === "system_admin")
                .map((link) => {
                  const active = isActiveLink(pathname, link.href);
                  const Icon = link.icon;
                  return (
                    <Link
                      key={link.href}
                      href={link.href}
                      onClick={() => setOpen(false)}
                      className={`flex min-h-[48px] items-center gap-3 rounded-xl px-3 text-[15px] transition-colors active:scale-[0.99] ${
                        active
                          ? "bg-itiAccent/15 font-semibold text-[var(--text)]"
                          : "text-[var(--text)]/80 hover:bg-white/[0.05]"
                      }`}
                    >
                      <Icon className={`h-5 w-5 shrink-0 ${active ? "text-itiAccent" : "text-[var(--muted)]"}`} aria-hidden="true" />
                      <span className="truncate">{link.label}</span>
                    </Link>
                  );
                })}
            </nav>

            <div className="border-t border-[var(--border-subtle)] p-3">
              <div className="flex items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-white/[0.03] px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-[var(--text)]">{roleLabel(role)}</p>
                  <p className="truncate text-[11px] text-[var(--muted)]">{name ?? "Signed in"}</p>
                </div>
                <button
                  type="button"
                  onClick={() => signOut({ callbackUrl: "/login" })}
                  className="flex h-11 min-w-[88px] items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-white/[0.04] px-3 text-xs font-semibold text-[var(--text)] transition-colors hover:bg-white/[0.08] active:scale-95"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  Sign out
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
