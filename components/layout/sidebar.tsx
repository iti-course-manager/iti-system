"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import {
  CalendarCheck,
  Filter,
  GraduationCap,
  LayoutDashboard,
  Settings,
  Database,
  Sparkles
} from "lucide-react";
import type { UserRole } from "@/lib/types";
import { APP_NAME } from "@/lib/constants";

const adminLinks = [
  { href: "/admin", label: "Dashboard", icon: LayoutDashboard },
  { href: "/admin/users", label: "System Users", icon: Settings },
  { href: "/interviews", label: "Interviews", icon: Filter },
  { href: "/classroom", label: "Classrooms", icon: CalendarCheck },
  { href: "/grades", label: "Final Grades", icon: GraduationCap },
  { href: "/data-manager", label: "Data Manager", icon: Database },
  { href: "/ai-cleaner", label: "AI Cleaner", icon: Sparkles },
  { href: "/admin/settings", label: "Admin Settings", icon: Settings },
];

const coordinatorLinks = [
  { href: "/coordinator", label: "Dashboard", icon: LayoutDashboard },
  { href: "/classroom", label: "Classrooms", icon: CalendarCheck },
];

export function Sidebar({ role }: { role: UserRole }) {
  const pathname = usePathname();
  const links = ['admin', 'system_admin'].includes(role) ? adminLinks : coordinatorLinks;

  return (
    <aside className="flex h-screen sticky top-0 w-64 flex-col bg-navy text-white">
      <div className="flex items-center gap-3 border-b border-white/10 px-5 py-6">
        <Image src="/ITI.png" alt="ITI Logo" width={40} height={40} style={{ width: 'auto', height: 'auto' }} className="object-contain" />
        <div>
          <p className="text-sm font-semibold text-white tracking-wide">{APP_NAME}</p>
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
                  ? "bg-red-800 text-white font-medium"
                  : "text-white/70 hover:bg-red-950/50 hover:text-white"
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
