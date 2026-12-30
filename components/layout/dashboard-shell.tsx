import type { ReactNode } from "react";
import { DashboardTitleSync } from "@/components/layout/dashboard-title-context";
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
    <>
      <DashboardTitleSync title={title} />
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
    </>
  );
}
