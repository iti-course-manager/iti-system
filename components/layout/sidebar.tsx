"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CalendarCheck,
  Filter,
  GraduationCap,
  LayoutDashboard,
  Settings,
  Users,
} from "lucide-react";
import type { UserRole } from "@/lib/types";
import { APP_NAME } from "@/lib/constants";

const adminLinks = [
  { href: "/admin", label: "Dashboard", icon: LayoutDashboard },
  { href: "/interviews", label: "Interviews", icon: Filter },
  { href: "/classroom", label: "Classrooms", icon: CalendarCheck },
  { href: "/grades", label: "Final Grades", icon: GraduationCap },
  { href: "/admin/settings", label: "Admin Settings", icon: Settings },
];

const coordinatorLinks = [
  { href: "/coordinator", label: "Dashboard", icon: LayoutDashboard },
  { href: "/classroom", label: "Classrooms", icon: CalendarCheck },
];

export function Sidebar({ role }: { role: UserRole }) {
  const pathname = usePathname();
  const links = role === "admin" ? adminLinks : coordinatorLinks;

  return (
    <aside className="flex h-full w-64 flex-col bg-navy text-white">
      <div className="flex items-center gap-3 border-b border-white/10 px-5 py-6">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent">
          <Users className="h-5 w-5" />
        </div>
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-white/60">ITI</p>
          <p className="text-sm font-semibold">{APP_NAME}</p>
        </div>
      </div>
      <nav className="flex-1 space-y-1 px-3 py-4">
        {links.map((link) => {
          const active =
            pathname === link.href ||
            (link.href !== "/admin" &&
              link.href !== "/coordinator" &&
              pathname.startsWith(link.href));
          const Icon = link.icon;
          return (
            <Link
              key={link.href}
              href={link.href}
              className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition ${
                active
                  ? "bg-white/10 text-white"
                  : "text-white/70 hover:bg-white/5 hover:text-white"
              }`}
            >
              <Icon className="h-4 w-4" />
              {link.label}
            </Link>
          );
        })}
      </nav>
      <p className="px-5 py-4 text-xs text-white/40">Role: {role}</p>
    </aside>
  );
}
