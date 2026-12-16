"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useState } from "react";
import type { LucideIcon } from "lucide-react";
import {
  BookOpen,
  CalendarCheck,
  Filter,
  GraduationCap,
  LayoutDashboard,
  Settings,
  Database,
  ChevronsLeft,
  ChevronsRight,
  ShieldCheck,
  UserRound,
  SlidersHorizontal,
} from "lucide-react";
import type { UserRole } from "@/lib/types";
import { APP_NAME } from "@/lib/constants";
import { useI18n } from "@/components/providers/i18n-provider";

export const adminLinks = [
  { href: "/admin", labelKey: "nav.dashboard", icon: LayoutDashboard },
  { href: "/admin/users", labelKey: "nav.systemUsers", icon: Settings, systemAdminOnly: true },
  { href: "/admin/settings", labelKey: "nav.settings", icon: SlidersHorizontal, systemAdminOnly: true },
  { href: "/admin/settings", labelKey: "nav.dbSync", icon: Database, systemAdminOnly: true },
  { href: "/interviews", labelKey: "nav.interviews", icon: Filter },
  { href: "/classroom", labelKey: "nav.classrooms", icon: CalendarCheck },
  { href: "/grades", labelKey: "nav.finalGrades", icon: GraduationCap },
  { href: "/quizzes", labelKey: "nav.questionBank", icon: BookOpen },
  { href: "/data-manager", labelKey: "nav.dataManager", icon: Database, systemAdminOnly: true },
  { href: "/guide", labelKey: "nav.guide", icon: BookOpen },
  { href: "/profile", labelKey: "nav.myProfile", icon: UserRound },
] as const;

export const instructorLinks = [
  { href: "/classroom", labelKey: "nav.myStudents", icon: CalendarCheck },
  { href: "/guide", labelKey: "nav.guide", icon: BookOpen },
  { href: "/profile", labelKey: "nav.myProfile", icon: UserRound },
] as const;

export const coordinatorLinks = [
  { href: "/coordinator", labelKey: "nav.coordinatorDashboard", icon: LayoutDashboard },
  { href: "/guide", labelKey: "nav.guide", icon: BookOpen },
  { href: "/profile", labelKey: "nav.myProfile", icon: UserRound },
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
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return typeof window !== "undefined" && localStorage.getItem(STORAGE_KEY) === "1";
    } catch {
      return false;
    }
  });
  const { t } = useI18n();

  function toggle() {
    setCollapsed((v) => {
      const next = !v;
      try {
        localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
      } catch {
        /* ignore */
      }
      window.dispatchEvent(new Event("iti:sidebar-toggle"));
      return next;
    });
  }

  return (
    <aside
      className={`sticky top-0 hidden h-screen shrink-0 flex-col border-r border-white/10 bg-[#0a0a0a]/95 backdrop-blur-md transition-[width] duration-300 ease-in-out md:flex ${
        collapsed ? "w-[76px]" : "w-[260px]"
      }`}
    >
      <div className="pointer-events-none absolute inset-y-0 left-0 w-px bg-gradient-to-b from-transparent via-[#e30613]/50 to-transparent" />

      <button
        type="button"
        onClick={toggle}
        title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        aria-expanded={!collapsed}
        className="group absolute -right-3 top-7 z-20 flex h-6 w-6 items-center justify-center rounded-full border border-white/10 bg-[#141414] text-zinc-500 shadow-md transition-all hover:scale-110 hover:border-itiPrimary/50 hover:bg-[#1a1a1a] hover:text-white"
      >
        {collapsed ? (
          <ChevronsRight className="h-3.5 w-3.5" />
        ) : (
          <ChevronsLeft className="h-3.5 w-3.5" />
        )}
      </button>

      <div className={`flex h-16 items-center border-b border-white/10 ${collapsed ? "justify-center px-2" : "gap-3 px-5"}`}>
        <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/5 p-1 ring-1 ring-white/10">
          <Image src="/ITI_icon.png" alt="ITI" width={32} height={32} className="h-8 w-8 object-contain" />
        </div>
        {!collapsed && (
          <div className="min-w-0">
            <p className="truncate text-[15px] font-bold tracking-tight text-zinc-100">{APP_NAME}</p>
            <p className="text-[10px] font-semibold uppercase tracking-[0.24em] text-itiPrimary">
              {roleLabel(role)}
            </p>
          </div>
        )}
      </div>

      <nav className={`flex-1 space-y-1 py-5 ${collapsed ? "px-2" : "px-3"}`}>
        {!collapsed && (
          <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.22em] text-zinc-500">
            Navigation
          </p>
        )}
        {navLinksForRole(role)
          .filter((l) => !("systemAdminOnly" in l && l.systemAdminOnly) || role === "system_admin")
          .map((link) => {
          const Icon = link.icon as LucideIcon;
          const active =
            pathname === link.href || (link.href !== "/admin" && pathname.startsWith(link.href + "/"));
          const label = t(link.labelKey);
          return (
            <Link
              key={link.href}
              href={link.href}
              title={collapsed ? label : undefined}
              className={`flex items-center gap-3 rounded-xl text-sm transition-all duration-200 ${
                collapsed ? "justify-center px-0 py-2.5" : "px-3 py-2.5"
              } ${
                active
                  ? "bg-itiPrimary/15 font-semibold text-itiPrimary shadow-[inset_0_0_0_1px_rgba(227,6,19,0.25)]"
                  : "font-medium text-zinc-400 hover:bg-white/5 hover:text-zinc-100"
              }`}
            >
              <Icon className={`h-4 w-4 shrink-0 ${active ? "text-itiPrimary" : ""}`} />
              {!collapsed && <span className="truncate">{label}</span>}
            </Link>
          );
        })}
      </nav>

      <div className={`border-t border-white/10 ${collapsed ? "px-2 py-4" : "p-4"}`}>
        <div className={`flex items-center ${collapsed ? "justify-center" : "gap-3 rounded-xl border border-white/[0.06] bg-white/[0.03] px-3 py-2.5"}`}>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-itiPrimary/30 to-black text-white ring-1 ring-white/10">
            <ShieldCheck className="h-4 w-4" />
          </span>
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-zinc-200">{roleLabel(role)}</p>
              <p className="truncate text-[11px] text-zinc-500">{name ?? "Signed in"}</p>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
