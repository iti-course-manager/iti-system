"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import type { LucideIcon } from "lucide-react";
import {
  BookOpen,
  CalendarCheck,
  Filter,
  GraduationCap,
  LayoutDashboard,
  Database,
  ChevronsLeft,
  ChevronsRight,
  ShieldCheck,
  UserRound,
  SlidersHorizontal,
} from "lucide-react";
import type { UserRole } from "@/lib/types";
import { APP_NAME } from "@/lib/constants";

// English-only labels (i18n removed from the UI).
export const adminLinks = [
  { href: "/admin", label: "Dashboard", icon: LayoutDashboard },
  { href: "/admin/users", label: "System Users", icon: ShieldCheck, systemAdminOnly: true },
  { href: "/admin/settings", label: "Settings", icon: SlidersHorizontal, systemAdminOnly: true },
  { href: "/interviews", label: "Interviews", icon: Filter },
  { href: "/classroom", label: "Classrooms", icon: CalendarCheck },
  { href: "/grades", label: "Final Grades", icon: GraduationCap },
  { href: "/quizzes", label: "Question Bank", icon: BookOpen },
  { href: "/data-manager", label: "Data Manager", icon: Database, systemAdminOnly: true },
  { href: "/guide", label: "System Guide", icon: BookOpen },
  { href: "/profile", label: "My Profile", icon: UserRound },
] as const;

export const instructorLinks = [
  { href: "/classroom", label: "My Students", icon: CalendarCheck },
  { href: "/guide", label: "System Guide", icon: BookOpen },
  { href: "/profile", label: "My Profile", icon: UserRound },
] as const;

export const coordinatorLinks = [
  { href: "/coordinator", label: "Coordinator Dashboard", icon: LayoutDashboard },
  { href: "/guide", label: "System Guide", icon: BookOpen },
  { href: "/profile", label: "My Profile", icon: UserRound },
] as const;

export function navLinksForRole(role: UserRole) {
  if (role === "admin" || role === "system_admin") return adminLinks;
  if (role === "coordinator") return coordinatorLinks;
  return instructorLinks;
}

export const ROLE_LABEL: Record<UserRole, string> = {
  system_admin: "System Admin",
  admin: "Admin",
  instructor: "Instructor",
  coordinator: "Coordinator",
};

export function roleLabel(role: UserRole): string {
  return ROLE_LABEL[role] || role;
}

const STORAGE_KEY = "iti:sidebar-collapsed";

export function Sidebar({ role, name }: { role: UserRole; name?: string | null }) {
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return typeof window !== "undefined" && localStorage.getItem(STORAGE_KEY) === "1";
    } catch {
      return false;
    }
  });

  function toggle() {
    setCollapsed((v) => {
      const next = !v;
      try { localStorage.setItem(STORAGE_KEY, next ? "1" : "0"); } catch {}
      window.dispatchEvent(new Event("iti:sidebar-toggle"));
      return next;
    });
  }

  return (
    <aside
      className={`sticky top-0 z-40 flex h-[calc(100vh-3.5rem)] shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--panel)] backdrop-blur-md transition-[width] duration-300 ease-in-out md:flex ${collapsed ? "w-[72px]" : "w-[256px]"}`}
    >
      <button
        type="button"
        onClick={toggle}
        title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        aria-expanded={!collapsed}
        className="absolute -right-3 top-6 z-20 flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--panel)] text-[var(--text)] shadow-sm transition-all hover:bg-white/[0.06] hover:text-white"
      >
        {collapsed ? (
          <ChevronsRight className="h-4 w-4" />
        ) : (
          <ChevronsLeft className="h-4 w-4" />
        )}
      </button>

      {/* Header */}
      <div className={`flex h-16 items-center border-b border-[var(--border-subtle)] ${collapsed ? "justify-center px-2" : "gap-3 px-4"}`}>
        <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/5 p-1 ring-1 ring-white/10">
          <Image src="/ITI_icon.png" alt="ITI" width={32} height={32} className="h-9 w-9 object-contain" />
        </div>
        {!collapsed && (
          <div className="min-w-0">
            <p className="truncate text-[14px] font-bold tracking-tight text-[var(--text)]">{APP_NAME}</p>
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--theme-accent)]">{roleLabel(role)}</p>
          </div>
        )}
      </div>

      <nav className={`flex-1 space-y-1 py-4 ${collapsed ? "px-2" : "px-3"}`}>
        {!collapsed && (
          <p className="px-3 pb-3 text-[10px] font-semibold uppercase tracking-[0.22em] text-[var(--muted)]">
            Navigation
          </p>
        )}
        {navLinksForRole(role)
          .filter((l) => !("systemAdminOnly" in l && l.systemAdminOnly) || role === "system_admin")
          .map((link) => {
            const Icon = link.icon as LucideIcon;
            const active =
              pathname === link.href || (link.href !== "/admin" && pathname.startsWith(link.href + "/"));
            return (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => router.push(link.href)}
                className={`flex min-h-[48px] items-center gap-3 rounded-xl px-3 py-2.5 transition-all duration-200 ${collapsed ? "justify-center px-0" : "px-4"} ${active ? "bg-itiAccent/15 font-semibold text-[var(--theme-accent)] shadow-[inset_0_0_0_1px_rgba(227,6,19,0.25)]" : "font-medium text-[var(--muted)] hover:bg-white/[0.04] hover:text-[var(--text)]"}`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${active ? "text-[var(--theme-accent)]" : ""}`} />
                {!collapsed && <span className="truncate">{link.label}</span>}
              </Link>
            );
          })}
      </nav>

      <div className={`border-t border-[var(--border-subtle)] ${collapsed ? "px-2 py-3" : "p-4"}`}>
        <div className={`flex items-center ${collapsed ? "justify-center px-2" : "gap-3 rounded-xl border border-white/[0.05] bg-white/[0.03] px-3 py-2.5"}`}>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-itiPrimary/30 to-black text-white ring-1 ring-white/10">
            <ShieldCheck className="h-4 w-4" />
          </span>
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <p className="truncate text-[10px] font-semibold text-[var(--text)]">{roleLabel(role)}</p>
              <p className="truncate text-[10px] text-[var(--muted)]">{name ?? "Signed in"}</p>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}