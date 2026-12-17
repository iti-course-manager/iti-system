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
      {/* Ambient High-Tech Command Center backdrop */}
      <div className="print:hidden pointer-events-none fixed inset-0 overflow-hidden" aria-hidden>
        <div className="bg-ambient-grid absolute inset-0 opacity-65" />
        <div className="absolute -top-24 left-1/4 h-[40rem] w-[36rem] rounded-full bg-[var(--theme-accent)]/[0.06] blur-[140px]" />
        <div className="absolute top-1/3 right-1/4 h-[32rem] w-[32rem] rounded-full bg-[var(--telemetry)]/[0.045] blur-[140px]" />
        <div className="absolute -bottom-32 right-0 h-[48rem] w-[48rem] rounded-full bg-[var(--theme-accent)]/[0.045] blur-[150px]" />
      </div>

      <Sidebar role={role} name={name} />
      <div className="relative flex min-w-0 flex-1 flex-col">
        <Header title={title} name={name} role={role} />
        {/* Print-only executive report banner */}
        <div className="hidden border-b border-zinc-300 pb-3 mb-4 print:block">
          <p className="text-xs font-semibold uppercase tracking-widest text-zinc-500">
            ITI Course Manager — Official Report
          </p>
          <h1 className="text-xl font-bold text-black">{title}</h1>
          <p className="text-xs text-zinc-600">
            Prepared by {name || role} · {new Date().toLocaleDateString()}
          </p>
        </div>
        <PageTransition>{children}</PageTransition>
      </div>
    </div>
  );
}
