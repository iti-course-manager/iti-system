"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogOut, Menu, X } from "lucide-react";
import { signOut, useSession } from "next-auth/react";
import { isNavItemActive, navGroupsForRole, roleLabel, type NavItem } from "@/components/layout/sidebar";
import { APP_NAME } from "@/lib/constants";
import { lockBodyScroll } from "@/lib/scrollLock";
import type { UserRole } from "@/lib/types";

const MOBILE_SCROLL_KEY = "iti:mobile-nav-scroll";
const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function MobileNav({ role, name }: { role: UserRole; name?: string | null }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const { data: session, status } = useSession();
  const rawPermissions = (session?.user as { permissions?: unknown } | undefined)?.permissions;
  const permissionsKnown = status === "authenticated" && Array.isArray(rawPermissions);
  const permissions = new Set<string>(
    Array.isArray(rawPermissions) ? (rawPermissions as string[]) : [],
  );
  const canSee = (item: NavItem) => {
    if (item.systemAdminOnly && role !== "system_admin") return false;
    if (!item.permission) return true;
    if (role === "system_admin") return true;
    if (!permissionsKnown) return true;
    return permissions.has(item.permission);
  };
  const navRef = useRef<HTMLElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const drawerRef = useRef<HTMLDivElement | null>(null);

  // Keep the drawer where the user left it between opens (it unmounts on close).
  const navScrollRef = useCallback((el: HTMLElement | null) => {
    navRef.current = el;
    if (el) {
      try {
        const saved = Number(localStorage.getItem(MOBILE_SCROLL_KEY));
        if (Number.isFinite(saved) && saved > 0) el.scrollTop = saved;
      } catch {}
    }
  }, []);

  const handleNavScroll = useCallback(() => {
    const el = navRef.current;
    if (!el) return;
    try {
      localStorage.setItem(MOBILE_SCROLL_KEY, String(el.scrollTop));
    } catch {}
  }, []);

  useEffect(() => {
    if (!open) return;
    const prevFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : triggerRef.current;
    const focusTimer = requestAnimationFrame(() => {
      const drawer = drawerRef.current;
      if (!drawer) return;
      const first = drawer.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
      (first ?? drawer).focus();
    });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        return;
      }
      if (event.key !== "Tab") return;
      const drawer = drawerRef.current;
      if (!drawer) return;
      const focusables = Array.from(drawer.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        (el) => el.offsetParent !== null,
      );
      if (focusables.length === 0) {
        event.preventDefault();
        return;
      }
      const first = focusables[0]!;
      const last = focusables[focusables.length - 1]!;
      const active = document.activeElement;
      if (event.shiftKey) {
        if (active === first || !drawer.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last || !drawer.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    };
    const mq = window.matchMedia("(min-width: 768px)");
    const onResize = () => {
      if (mq.matches) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    mq.addEventListener("change", onResize);
    const releaseScroll = lockBodyScroll();
    return () => {
      cancelAnimationFrame(focusTimer);
      document.removeEventListener("keydown", onKey);
      mq.removeEventListener("change", onResize);
      releaseScroll();
      prevFocused?.focus?.();
    };
  }, [open]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open navigation menu"
        aria-expanded={open}
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--panel)] text-[var(--text)] transition-colors hover:bg-white/[0.08] active:scale-95 md:hidden"
      >
        <Menu className="h-5 w-5" aria-hidden="true" />
      </button>

      {open && typeof document !== "undefined"
        ? createPortal(
            <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Navigation menu">
          <button
            type="button"
            data-scrim
            onClick={() => setOpen(false)}
            aria-label="Close navigation menu"
            className="absolute inset-0 cursor-default bg-black/60 backdrop-blur-sm"
            tabIndex={-1}
          />
          <div ref={drawerRef} tabIndex={-1} className="animate-drawer-in absolute inset-y-0 left-0 flex w-[84%] max-w-xs flex-col border-r border-[var(--border-subtle)] bg-[var(--bg)] shadow-2xl focus:outline-none">
            <div className="flex h-16 items-center justify-between border-b border-[var(--border-subtle)] px-4">
              <div className="flex min-w-0 items-center gap-3">
                <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/5 p-1 ring-1 ring-white/10">
                  <Image src="/ITI_icon.png" alt="ITI" width={32} height={32} className="h-9 w-9 object-contain" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold tracking-tight text-[var(--text)]">{APP_NAME}</p>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--theme-accent)]">{roleLabel(role)}</p>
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

            <nav ref={navScrollRef} onScroll={handleNavScroll} className="flex-1 space-y-4 overflow-y-auto px-3 py-3" aria-label="Navigation menu">
              {navGroupsForRole(role)
                .map((group) => ({
                  ...group,
                  items: group.items.filter(canSee),
                }))
                .filter((group) => group.items.length > 0)
                .map((group) => (
                  <div key={group.label}>
                    <p className="mb-1 px-3 text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--muted)]">
                      {group.label}
                    </p>
                    <div className="space-y-0.5">
                      {group.items.map((link) => {
                        const active = isNavItemActive(pathname, link.href);
                        const Icon = link.icon;
                        return (
                          <Link
                            key={link.href}
                            href={link.href}
                            aria-current={active ? "page" : undefined}
                            onClick={() => setOpen(false)}
                            className={`flex min-h-[44px] items-center gap-3 rounded-xl px-3 text-sm transition-colors active:scale-[0.99] ${active ? "bg-itiAccent/15 font-semibold text-[var(--theme-accent)]" : "text-[var(--text)]/80 hover:bg-white/[0.05]"}`}
                          >
                            <Icon className={`h-4 w-4 shrink-0 ${active ? "text-[var(--theme-accent)]" : "text-[var(--muted)]"}`} aria-hidden="true" />
                            <span className="flex-1 truncate">{link.label}</span>
                            {link.badge && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-emerald-400">
                                {link.badge}
                              </span>
                            )}
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                ))}
            </nav>

            <div className="border-t border-[var(--border-subtle)] p-3">
              <div className="flex items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-white/[0.03] px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[10px] font-semibold text-[var(--text)]">{roleLabel(role)}</p>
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
        </div>,
            document.body,
          )
        : null}
    </>
  );
}