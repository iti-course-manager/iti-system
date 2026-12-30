"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { motion } from "framer-motion";
import type { LucideIcon } from "lucide-react";
import {
  Activity,
  BarChart3,
  BookMarked,
  BookOpen,
  CalendarCheck,
  CalendarClock,
  ChevronsLeft,
  ChevronsRight,
  ClipboardCheck,
  Database,
  Filter,
  GraduationCap,
  HelpCircle,
  History,
  KeyRound,
  LayoutDashboard,
  Megaphone,
  MessageCircle,
  Presentation,
  ShieldCheck,
  SlidersHorizontal,
  UserRound,
  Users,
} from "lucide-react";
import type { UserRole } from "@/lib/types";
import { APP_NAME } from "@/lib/constants";

export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  systemAdminOnly?: boolean;
  badge?: string;
  /** Optional permission key; when set, item shows only if user has it. */
  permission?: string;
};

export type NavGroup = {
  label: string;
  items: readonly NavItem[];
};

export const adminNavGroups: readonly NavGroup[] = [
  {
    label: "Command",
    items: [
      { href: "/admin", label: "Dashboard", icon: LayoutDashboard },
      { href: "/admin/operations", label: "Live Operations", icon: Activity, badge: "Live" },
      { href: "/admin/live-board", label: "Live Board", icon: Presentation },
    ],
  },
  {
    label: "Communication",
    items: [
      { href: "/announcements", label: "Announcements", icon: Megaphone },
      { href: "/chat", label: "Chat", icon: MessageCircle },
    ],
  },
  {
    label: "Admissions",
    items: [
      { href: "/interviews", label: "Interviews", icon: Filter },
      { href: "/interviews/schedule", label: "Schedule Slots", icon: CalendarClock },
      { href: "/interviews/exam", label: "Exam Kiosk", icon: ClipboardCheck },
      { href: "/quizzes", label: "Question Bank", icon: BookOpen },
    ],
  },
  {
    label: "Training",
    items: [
      { href: "/courses", label: "Courses", icon: BookMarked },
      { href: "/classroom", label: "Classrooms", icon: CalendarCheck },
      { href: "/grades", label: "Final Grades", icon: GraduationCap },
      { href: "/students/monitor", label: "Student Directory", icon: Users },
    ],
  },
  {
    label: "Intelligence",
    items: [
      { href: "/reports", label: "Reports Hub", icon: BarChart3 },
      { href: "/data-manager", label: "Data Manager", icon: Database, systemAdminOnly: true },
    ],
  },
  {
    label: "System",
    items: [
      { href: "/admin/users", label: "System Users", icon: ShieldCheck, systemAdminOnly: true },
      { href: "/admin/roles", label: "Roles & Permissions", icon: KeyRound, systemAdminOnly: true },
      { href: "/admin/logs", label: "Activity Logs", icon: History },
      { href: "/admin/settings", label: "Settings", icon: SlidersHorizontal, systemAdminOnly: true },
      { href: "/guide", label: "System Guide", icon: HelpCircle },
      { href: "/profile", label: "My Profile", icon: UserRound },
    ],
  },
] as const;

export const instructorNavGroups: readonly NavGroup[] = [
  {
    label: "Workspace",
    items: [
      { href: "/instructor", label: "Overview", icon: LayoutDashboard },
      { href: "/courses", label: "Courses", icon: BookMarked },
      { href: "/classroom", label: "My Students", icon: CalendarCheck },
      { href: "/grades", label: "Final Grades", icon: GraduationCap },
      { href: "/interviews", label: "Interviews", icon: Filter },
      { href: "/interviews/exam", label: "Exam / Appeals", icon: ClipboardCheck, permission: "decide_appeals" },
      { href: "/reports", label: "Reports", icon: BarChart3, permission: "view_reports" },
    ],
  },
  {
    label: "Communication",
    items: [
      { href: "/announcements", label: "Announcements", icon: Megaphone },
      { href: "/chat", label: "Chat", icon: MessageCircle },
    ],
  },
  {
    label: "Account",
    items: [
      { href: "/guide", label: "System Guide", icon: HelpCircle },
      { href: "/profile", label: "My Profile", icon: UserRound },
    ],
  },
] as const;

export const coordinatorNavGroups: readonly NavGroup[] = [
  {
    label: "Workspace",
    items: [
      { href: "/coordinator", label: "Coordinator Dashboard", icon: LayoutDashboard },
      { href: "/reports", label: "Reports", icon: BarChart3, permission: "view_reports" },
    ],
  },
  {
    label: "Communication",
    items: [
      { href: "/announcements", label: "Announcements", icon: Megaphone },
      { href: "/chat", label: "Chat", icon: MessageCircle },
    ],
  },
  {
    label: "Account",
    items: [
      { href: "/guide", label: "System Guide", icon: HelpCircle },
      { href: "/profile", label: "My Profile", icon: UserRound },
    ],
  },
] as const;

export const adminLinks: readonly NavItem[] = adminNavGroups.flatMap((g) => g.items);
export const instructorLinks: readonly NavItem[] = instructorNavGroups.flatMap((g) => g.items);
export const coordinatorLinks: readonly NavItem[] = coordinatorNavGroups.flatMap((g) => g.items);

export function navGroupsForRole(role: UserRole): readonly NavGroup[] {
  if (role === "admin" || role === "system_admin") return adminNavGroups;
  if (role === "coordinator") return coordinatorNavGroups;
  return instructorNavGroups;
}

export function navLinksForRole(role: UserRole): readonly NavItem[] {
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

export function isNavItemActive(pathname: string, href: string): boolean {
  if (pathname === href) return true;
  if (href === "/admin" || href === "/coordinator" || href === "/instructor") return false;
  if (
    href === "/interviews" &&
    (pathname.startsWith("/interviews/exam") || pathname.startsWith("/interviews/schedule"))
  ) {
    return false;
  }
  if (href === "/students/monitor" && pathname.startsWith("/students/")) return true;
  return pathname.startsWith(`${href}/`);
}

const STORAGE_KEY = "iti:sidebar-collapsed";
const SCROLL_STORAGE_KEY = "iti:sidebar-scroll";

function subscribeSidebar(onChange: () => void) {
  window.addEventListener("iti:sidebar-toggle", onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener("iti:sidebar-toggle", onChange);
    window.removeEventListener("storage", onChange);
  };
}

function getSidebarSnapshot(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function Sidebar({ role, name }: { role: UserRole; name?: string | null }) {
  const pathname = usePathname();
  const { data: session, status } = useSession();
  const rawPermissions = (session?.user as { permissions?: unknown } | undefined)?.permissions;
  const permissionsKnown = status === "authenticated" && Array.isArray(rawPermissions);
  const permissions = new Set<string>(
    Array.isArray(rawPermissions) ? (rawPermissions as string[]) : [],
  );
  const collapsed = useSyncExternalStore(subscribeSidebar, getSidebarSnapshot, () => false);
  const navRef = useRef<HTMLElement | null>(null);
  const [unread, setUnread] = useState<{ announcements: number; chat: number; notifications: number }>({ announcements: 0, chat: 0, notifications: 0 });

  const prevPathRef = useRef<string>(pathname);
  const fetchUnreadRef = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const res = await fetch("/api/unread-counts", { cache: "no-store" });
        if (!res.ok || !alive) return;
        const data = (await res.json()) as { announcements?: number; chat?: number; notifications?: number };
        if (alive) setUnread({ announcements: Number(data.announcements || 0), chat: Number(data.chat || 0), notifications: Number(data.notifications || 0) });
      } catch {
        // ignore badge failures
      }
    };
    fetchUnreadRef.current = load;
    void load();
    const t = setInterval(load, 45000);
    const onFocus = () => { void load(); };
    window.addEventListener("focus", onFocus);
    return () => { alive = false; clearInterval(t); window.removeEventListener("focus", onFocus); };
  }, []);

  useEffect(() => {
    const prev = prevPathRef.current;
    prevPathRef.current = pathname;
    if (prev !== pathname && (prev.startsWith("/chat") || prev.startsWith("/announcements"))) {
      void fetchUnreadRef.current();
    }
  }, [pathname]);

  // The sidebar remounts on every navigation (DashboardShell is per-page, not
  // in the layout), which reset its scroll. Persist scrollTop and restore it
  // on mount so the nav stays where the user left it. Stable callback ref =
  // runs on mount only, before paint.
  const navScrollRef = useCallback((el: HTMLElement | null) => {
    navRef.current = el;
    if (el) {
      try {
        const saved = Number(localStorage.getItem(SCROLL_STORAGE_KEY));
        if (Number.isFinite(saved) && saved > 0) el.scrollTop = saved;
      } catch {}
    }
  }, []);

  const handleNavScroll = useCallback(() => {
    const el = navRef.current;
    if (!el) return;
    try {
      localStorage.setItem(SCROLL_STORAGE_KEY, String(el.scrollTop));
    } catch {}
  }, []);

  // Re-apply after a navigation that reused this mount (no-op on first mount,
  // where the ref callback already restored it).
  useEffect(() => {
    const el = navRef.current;
    if (!el) return;
    try {
      const saved = Number(localStorage.getItem(SCROLL_STORAGE_KEY));
      if (Number.isFinite(saved)) el.scrollTop = saved;
    } catch {}
  }, [pathname]);

  function toggle() {
    const next = !collapsed;
    try {
      localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
    } catch {}
    window.dispatchEvent(new Event("iti:sidebar-toggle"));
  }

  const canSee = (item: NavItem) => {
    if (item.systemAdminOnly && role !== "system_admin") return false;
    if (!item.permission) return true;
    if (role === "system_admin") return true;
    // Before session permissions load, fall back to role-based nav (page/API still enforce).
    if (!permissionsKnown) return true;
    return permissions.has(item.permission);
  };

  const groups = navGroupsForRole(role)
    .map((group) => ({
      ...group,
      items: group.items.filter(canSee),
    }))
    .filter((group) => group.items.length > 0);

  return (
    <aside
      className={`print:hidden sticky top-0 z-[45] hidden h-screen shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--panel)]/95 backdrop-blur-xl transition-[width] duration-300 ease-in-out md:flex ${collapsed ? "w-[74px]" : "w-[262px]"}`}
    >
      <button
        type="button"
        onClick={toggle}
        title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        aria-expanded={!collapsed}
        className="absolute -right-3.5 top-5 z-20 flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--panel-solid)] text-[var(--muted)] shadow-md transition-all hover:border-itiAccent/40 hover:text-[var(--text)]"
      >
        {collapsed ? (
          <ChevronsRight className="h-3.5 w-3.5" />
        ) : (
          <ChevronsLeft className="h-3.5 w-3.5" />
        )}
      </button>

      {/* Brand Header */}
      <div className={`flex h-16 items-center border-b border-[var(--border-subtle)] ${collapsed ? "justify-center px-2" : "gap-3 px-4"}`}>
        <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-itiAccent/25 via-transparent to-[var(--telemetry)]/15 p-1 ring-1 ring-itiAccent/35 shadow-[0_0_20px_-6px_color-mix(in_srgb,var(--theme-accent)_70%,transparent)]">
          <Image src="/ITI_icon.png" alt="ITI" width={32} height={32} className="h-8 w-8 object-contain" />
        </div>
        {!collapsed && (
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-bold tracking-tight text-[var(--text)]">{APP_NAME}</p>
            <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[9px] font-semibold uppercase tracking-[0.18em] text-[var(--telemetry)]">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
              <span>SYS ONLINE</span>
            </div>
          </div>
        )}
      </div>

      {/* Grouped Telemetry Navigation */}
      <nav ref={navScrollRef} onScroll={handleNavScroll} className={`flex-1 space-y-4 overflow-y-auto py-4 ${collapsed ? "px-2" : "px-3"}`} aria-label="Main navigation">
        {groups.map((group, groupIdx) => (
          <div key={group.label} className={groupIdx > 0 && collapsed ? "border-t border-[var(--border-subtle)] pt-3" : ""}>
            {!collapsed && (
              <p className="mb-1.5 px-3 font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--muted)]/75">
                <span className="text-[var(--telemetry)]/80">0{groupIdx + 1}</span> {"//"} {group.label}
              </p>
            )}
            <div className="space-y-0.5">
              {group.items.map((link) => {
                const Icon = link.icon;
                const active = isNavItemActive(pathname, link.href);
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    aria-label={collapsed ? link.label : undefined}
                    aria-current={active ? "page" : undefined}
                    title={collapsed ? link.label : undefined}
                    className={`group relative flex min-h-[40px] items-center gap-3 rounded-xl px-3 py-2 text-[13px] transition-colors duration-150 ${collapsed ? "justify-center px-0" : "px-3.5"} ${
                      active
                        ? "font-semibold text-[var(--text)]"
                        : "font-medium text-[var(--muted)] hover:bg-white/[0.04] hover:text-[var(--text)]"
                    }`}
                  >
                    {active && (
                      <>
                        <motion.span
                          layoutId="sidebar-active-pill"
                          transition={{ type: "spring", stiffness: 380, damping: 32 }}
                          className="absolute inset-0 -z-10 rounded-xl bg-gradient-to-r from-itiAccent/18 via-itiAccent/8 to-transparent ring-1 ring-inset ring-itiAccent/30"
                        />
                        <motion.span
                          layoutId="sidebar-active-beacon"
                          transition={{ type: "spring", stiffness: 380, damping: 32 }}
                          className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-[var(--theme-accent)] shadow-[0_0_10px_var(--theme-accent)]"
                        />
                      </>
                    )}
                    <span className="relative shrink-0">
                      <Icon
                        className={`h-4 w-4 shrink-0 transition-transform duration-150 group-hover:scale-105 ${
                          active ? "text-[var(--theme-accent)]" : ""
                        }`}
                      />
                      {collapsed && (() => {
                        const count = link.href === "/announcements" ? unread.announcements : link.href === "/chat" ? unread.chat : 0;
                        return count > 0 ? <span className="absolute -right-1.5 -top-1.5 h-2.5 w-2.5 rounded-full bg-itiAccent ring-2 ring-[var(--panel)]" /> : null;
                      })()}
                    </span>
                    {!collapsed && (
                      <>
                        <span className="min-w-0 flex-1 truncate">{link.label}</span>
                        {(() => {
                          const count = link.href === "/announcements" ? unread.announcements : link.href === "/chat" ? unread.chat : 0;
                          if (link.badge) {
                            return (
                              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-emerald-400">
                                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                                {link.badge}
                              </span>
                            );
                          }
                          if (count > 0) {
                            return (
                              <span className="inline-flex min-w-[20px] items-center justify-center rounded-full bg-itiAccent px-1.5 py-0.5 text-[10px] font-bold text-white shadow-[0_0_10px_rgba(220,38,38,0.35)]">
                                {count > 99 ? "99+" : count}
                              </span>
                            );
                          }
                          return null;
                        })()}
                      </>
                    )}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Footer Identity Card */}
      <div className={`border-t border-[var(--border-subtle)] ${collapsed ? "px-2 py-3" : "p-3"}`}>
        <Link
          href="/profile"
          aria-label="My Profile"
          title={collapsed ? "My Profile" : undefined}
          className={`flex items-center transition-colors hover:bg-white/[0.05] ${
            collapsed
              ? "justify-center rounded-xl p-2"
              : "gap-3 rounded-xl border border-[var(--border-subtle)] bg-white/[0.02] px-3 py-2"
          }`}
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-itiAccent/30 to-black/60 text-white ring-1 ring-white/10">
            <ShieldCheck className="h-4 w-4" />
          </span>
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-[var(--text)]">{name || roleLabel(role)}</p>
              <p className="truncate text-[10px] font-medium text-[var(--muted)]">{roleLabel(role)}</p>
            </div>
          )}
        </Link>
      </div>
    </aside>
  );
}
