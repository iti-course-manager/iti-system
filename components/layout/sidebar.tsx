"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  CalendarCheck,
  Filter,
  GraduationCap,
  LayoutDashboard,
  Settings,
  Database,
  Sparkles,
  ChevronsLeft,
  ChevronsRight,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import type { UserRole } from "@/lib/types";
import { APP_NAME } from "@/lib/constants";

const adminLinks = [
  { href: "/admin", label: "Dashboard", icon: LayoutDashboard },
  { href: "/admin/users", label: "System Users", icon: Settings, systemAdminOnly: true },
  { href: "/interviews", label: "Interviews", icon: Filter },
  { href: "/classroom", label: "Classrooms", icon: CalendarCheck },
  { href: "/grades", label: "Final Grades", icon: GraduationCap },
  { href: "/data-manager", label: "Data Manager", icon: Database },
  { href: "/ai-cleaner", label: "AI Cleaner", icon: Sparkles },
  { href: "/profile", label: "My Profile", icon: UserRound },
];

const coordinatorLinks = [
  { href: "/coordinator", label: "Dashboard", icon: LayoutDashboard },
  { href: "/classroom", label: "Classrooms", icon: CalendarCheck },
  { href: "/profile", label: "My Profile", icon: UserRound },
];

const instructorLinks = [
  { href: "/interviews", label: "Interviews", icon: Filter },
  { href: "/classroom", label: "Classrooms", icon: CalendarCheck },
  { href: "/profile", label: "My Profile", icon: UserRound },
];

const ROLE_LABEL: Record<string, string> = {
  system_admin: "System Admin",
  admin: "Admin",
  coordinator: "Coordinator",
  instructor: "Instructor",
};

export function Sidebar({ role }: { role: UserRole }) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const links = ["admin", "system_admin"].includes(role)
    ? adminLinks
    : role === "instructor"
      ? instructorLinks
      : coordinatorLinks;

  // Intentional mount-only read: localStorage is unavailable during SSR, and a
  // lazy initializer would hydrate-mismatch when the saved state is collapsed.
  useEffect(() => {
    try {
      const saved = localStorage.getItem("iti-sidebar-collapsed");
      // eslint-disable-next-line react-hooks/set-state-in-effect -- see above
      if (saved !== null) setCollapsed(saved === "1");
    } catch {
      /* storage unavailable — keep default */
    }
  }, []);

  const toggle = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("iti-sidebar-collapsed", next ? "1" : "0");
      } catch {
        /* storage unavailable — keep in-memory state */
      }
      return next;
    });
  };

  return (
    <motion.aside
      initial={false}
      animate={{ width: collapsed ? 80 : 264 }}
      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
      className="sticky top-0 flex h-screen shrink-0 flex-col overflow-hidden border-r border-white/[0.06] bg-[#0a0a0d]/90 backdrop-blur-xl"
    >
      {/* Brand */}
      <div className="flex items-center gap-3 px-5 pb-5 pt-6">
        <div className="relative shrink-0">
          <div className="absolute -inset-1.5 rounded-xl bg-rose-600/30 blur-md" />
          <Image
            src="/ITI.png"
            alt="ITI Logo"
            width={38}
            height={38}
            style={{ width: "auto", height: "auto" }}
            className="relative object-contain"
          />
        </div>
        {!collapsed && (
          <motion.div
            initial={{ opacity: 0, x: -6 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.2, delay: 0.08 }}
            className="min-w-0"
          >
            <p className="truncate text-sm font-bold tracking-wide text-zinc-100">{APP_NAME}</p>
            <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-rose-500/90">
              Control Center
            </p>
          </motion.div>
        )}
      </div>

      {/* Nav */}
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-2">
        {links
          .filter((link) => !("systemAdminOnly" in link) || role === "system_admin")
          .map((link, i) => {
          const active =
            pathname === link.href ||
            (link.href !== "/admin" &&
              link.href !== "/coordinator" &&
              pathname.startsWith(link.href));
          const Icon = link.icon;
          return (
            <motion.div
              key={link.href}
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.25, delay: 0.03 * i }}
            >
              <Link
                href={link.href}
                title={collapsed ? link.label : undefined}
                className={`group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-all duration-200 ${
                  collapsed ? "justify-center" : ""
                } ${
                  active
                    ? "bg-gradient-to-r from-rose-600/25 to-rose-600/5 font-semibold text-white shadow-[0_0_20px_-6px_rgb(225_29_72/0.6)]"
                    : "text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-100"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="sidebar-active-glow"
                    className="absolute left-0 top-1/2 h-6 w-1 -translate-y-1/2 rounded-r-full bg-gradient-to-b from-rose-400 to-rose-700 shadow-[0_0_12px_2px_rgb(225_29_72/0.7)]"
                    transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                  />
                )}
                <Icon
                  className={`h-[18px] w-[18px] shrink-0 transition-colors ${
                    active ? "text-rose-400" : "text-zinc-500 group-hover:text-zinc-200"
                  }`}
                />
                {!collapsed && <span className="truncate">{link.label}</span>}
                {collapsed && (
                  <span className="pointer-events-none absolute left-full top-1/2 z-50 ml-3 -translate-y-1/2 whitespace-nowrap rounded-lg border border-white/10 bg-[#16161c] px-2.5 py-1.5 text-xs font-medium text-zinc-200 opacity-0 shadow-xl transition-opacity duration-150 group-hover:opacity-100">
                    {link.label}
                  </span>
                )}
              </Link>
            </motion.div>
          );
        })}
      </nav>

      {/* Footer */}
      <div className="space-y-2 border-t border-white/[0.06] p-3">
        {!collapsed ? (
          <div className="flex items-center gap-2.5 rounded-xl border border-white/[0.06] bg-white/[0.03] px-3 py-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-rose-500/30 to-rose-900/30 text-rose-300">
              <ShieldCheck className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-zinc-200">
                {ROLE_LABEL[role] ?? role}
              </p>
              <p className="text-[11px] text-zinc-500">Signed in</p>
            </div>
          </div>
        ) : (
          <div
            title={ROLE_LABEL[role] ?? role}
            className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl border border-white/[0.06] bg-white/[0.03] text-rose-300"
          >
            <ShieldCheck className="h-4 w-4" />
          </div>
        )}
        <button
          type="button"
          onClick={toggle}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/[0.06] bg-transparent py-2 text-xs font-medium text-zinc-500 transition-colors hover:bg-white/[0.05] hover:text-zinc-200"
        >
          {collapsed ? <ChevronsRight className="h-4 w-4" /> : <ChevronsLeft className="h-4 w-4" />}
          {!collapsed && "Collapse"}
        </button>
      </div>
    </motion.aside>
  );
}
