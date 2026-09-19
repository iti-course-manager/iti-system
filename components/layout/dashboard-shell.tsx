import type { ReactNode } from "react";
import { Header } from "@/components/layout/header";
import { Sidebar } from "@/components/layout/sidebar";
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
    <div className="flex min-h-screen bg-surface">
      <Sidebar role={role} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Header title={title} name={name} role={role} />
        <main className="flex-1 p-6">{children}</main>
      </div>
    </div>
  );
}
