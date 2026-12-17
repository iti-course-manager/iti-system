import type { ReactNode } from "react";
import { Sidebar } from "@/components/layout/sidebar";
import { Header } from "@/components/layout/header";
import { PageTransition } from "@/components/layout/page-transition";
import type { UserRole } from "@/lib/types";

export function DashboardShell({
  role,
  name,
  title,
  children,
}: {
  role: UserRole;
  name?: string | null;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="relative flex min-h-screen bg-[var(--bg)] text-[var(--text)]">
      {/* Ambient background accents */}
      <div className="pointer-events-none fixed inset-0" aria-hidden>
        <div className="absolute top-0 left-1/4 h-[56rem] w-[42rem] rounded-full bg-[#e30613]/[0.04] blur-[140px]" />
        <div className="absolute bottom-0 right-0 h-[80rem] w-[80rem] rounded-full bg-[#8f040d]/[0.05] blur-[140px]" />
      </div>

      <Sidebar role={role} />
      <div className="relative flex min-w-0 flex-1 flex-col">
        <Header title={title} name={name} role={role} />
        <PageTransition>{children}</PageTransition>
      </div>
    </div>
  );
}