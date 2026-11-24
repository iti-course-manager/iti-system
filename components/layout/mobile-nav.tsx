"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogOut, Menu, ShieldCheck, X } from "lucide-react";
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
 * Mobile navigation: hamburger button (md and below) opening a full-screen
 * overlay menu. Links are shared with the desktop sidebar — same role
 * filtering, same active-glow treatment.
 *
 * Visibility is CSS-first on purpose: the overlay and links render fully
 * opaque with plain CSS entrance keyframes, so a stalled JS animation
 * thread can never strand the menu invisible. No framer-motion here.
 */
export function MobileNav({ role, name }: { role: UserRole; name?: string | null }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const links = navLinksForRole(role);

  // Escape to close + body scroll-lock while open.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open ]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open navigation menu"
        aria-expanded={open}
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-zinc-200 transition-colors hover:bg-white/[0.08] hover:text-white active:scale-95 md:hidden"
      >
        <Menu className="h-5 w-5" />
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex flex-col bg-black/95 backdrop-blur-2xl animate-pop md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          {/* Tap-outside layer (phones have no Escape key). */}
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={() => setOpen(false)}
            className="absolute inset-0 cursor-default"
            tabIndex={-1}
          />
          <div className="pointer-events-none absolute inset-0" aria-hidden>
            <div className="absolute left-1/2 top-[-8rem] h-72 w-[28rem] -translate-x-1/2 rounded-full bg-itiAccent/[0.14] blur-[110px]" />
            <div className="absolute bottom-[-6rem] right-[-4rem] h-64 w-64 rounded-full bg-itiAccent/[0.12] blur-[90px]" />
          </div>

          <div className="relative flex items-center justify-between px-5 pb-4 pt-5">
            <div className="flex min-w-0 items-center gap-3">
              <div className="relative shrink-0">
                <div className="absolute -inset-1.5 rounded-xl bg-itiAccent/30 blur-md" />
                <Image
                  src="/ITI.png"
                  alt="ITI Logo"
                  width={34}
                  height={34}
                  style={{ width: "auto", height: "auto" }}
                  className="relative object-contain"
                />
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold tracking-wide text-zinc-100">{APP_NAME}</p>
                <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-itiAccent/90">
                  Control Center
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close navigation menu"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-zinc-200 transition-colors hover:bg-white/[0.08] hover:text-white active:scale-95"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <nav className="relative min-h-0 flex-1 space-y-1.5 overflow-y-auto px-4 py-2" aria-label="Mobile">
            {links.length === 0 ? (
              <p className="rounded-xl border border-white/10 bg-white/[0.03] p-4 text-center text-sm text-zinc-400">
                No navigation items for your role.
              </p>
            ) : (
              links.map((link, i) => {
                const active = isActiveLink(pathname, link.href);
                const Icon = link.icon;
                return (
                  <div
                    key={link.href}
                    className="animate-rise"
                    style={{ animationDelay: `${Math.min(i, 7) * 30}ms` }}
                  >
                    <Link
                      href={link.href}
                      onClick={() => setOpen(false)}
                      className={`flex min-h-[52px] items-center gap-3.5 rounded-2xl px-4 text-[15px] transition-colors active:scale-[0.99] ${
                        active
                          ? "bg-gradient-to-r from-itiAccent/25 to-itiAccent/5 font-semibold text-white shadow-[0_0_20px_-6px_color-mix(in_srgb,var(--theme-accent)_60%,transparent)]"
                          : "text-zinc-300 hover:bg-white/[0.05] hover:text-white"
                      }`}
                    >
                      <Icon className={`h-5 w-5 shrink-0 ${active ? "text-itiAccent" : "text-zinc-500"}`} />
                      <span className="truncate">{link.label}</span>
                    </Link>
                  </div>
                );
              })
            )}
          </nav>

          <div className="relative space-y-2 border-t border-white/[0.06] p-4">
            <div className="flex items-center gap-2.5 rounded-xl border border-white/[0.06] bg-white/[0.03] px-3 py-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-itiAccent/30 to-black text-white">
                <ShieldCheck className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-zinc-200">{roleLabel(role)}</p>
                <p className="truncate text-[11px] text-zinc-500">{name ?? "Signed in"}</p>
              </div>
              <button
                type="button"
                onClick={() => signOut({ callbackUrl: "/login" })}
                className="flex h-11 min-w-[88px] items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 text-xs font-semibold text-zinc-200 transition-colors hover:bg-white/[0.08] active:scale-95"
              >
                <LogOut className="h-4 w-4" />
                Sign out
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
