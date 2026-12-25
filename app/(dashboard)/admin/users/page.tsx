import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getRequiredSession } from "@/lib/session";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { UsersClient } from "./users-client";
import { getSystemUsers } from "@/lib/users";
import { toSafeUser } from "@/lib/userProfile";
import { canViewFullNationalId, displayNationalId } from "@/lib/nationalIdSecurity";

export default async function AdminUsersPage() {
  const session = await getRequiredSession();

  if (session.user.role !== "system_admin") {
    redirect("/admin");
  }

  // Project to a hash/token-free DTO — password material never reaches the browser.
  // National ID is masked for non-admins (system_admin gets full value).
  const users = (await getSystemUsers()).map((u) => {
    const safe = toSafeUser(u);
    return {
      ...safe,
      nationalId: displayNationalId(u.nationalId, session.user.role),
      canViewFullNationalId: canViewFullNationalId(session.user.role),
    };
  });
  const { filterRoundTabs, getMainSheetTabs } = await import("@/lib/googleSheets");
  const allTabs = await getMainSheetTabs();
  const rounds = filterRoundTabs(allTabs);

  const roleCounts = {
    system_admin: users.filter((u) => u.role === "system_admin").length,
    admin: users.filter((u) => u.role === "admin").length,
    instructor: users.filter((u) => u.role === "instructor").length,
    coordinator: users.filter((u) => u.role === "coordinator").length,
  };

  return (
    <DashboardShell role={session.user.role} name={session.user.name} title="User Management">
      <div className="space-y-5">
        <div className="glass-panel hud-brackets mesh-crimson p-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-[var(--telemetry)]">
                ACCESS CONTROL // OPERATOR ROSTER
              </p>
              <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--text)]">
                System Users &amp; Permissions
              </h1>
              <p className="mt-1 text-xs text-[var(--muted)]">
                Provision accounts, assign roles and classroom rounds, and manage credentials.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--panel-solid)]/80 px-3 py-2 text-center">
                <p className="font-mono text-lg font-bold text-[var(--theme-accent)]">{roleCounts.system_admin}</p>
                <p className="text-[10px] uppercase tracking-wider text-[var(--muted)]">Sys Admin</p>
              </div>
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--panel-solid)]/80 px-3 py-2 text-center">
                <p className="font-mono text-lg font-bold text-[var(--text)]">{roleCounts.admin}</p>
                <p className="text-[10px] uppercase tracking-wider text-[var(--muted)]">Admins</p>
              </div>
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--panel-solid)]/80 px-3 py-2 text-center">
                <p className="font-mono text-lg font-bold text-[var(--telemetry)]">{roleCounts.instructor}</p>
                <p className="text-[10px] uppercase tracking-wider text-[var(--muted)]">Instructors</p>
              </div>
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--panel-solid)]/80 px-3 py-2 text-center">
                <p className="font-mono text-lg font-bold text-emerald-300">{roleCounts.coordinator}</p>
                <p className="text-[10px] uppercase tracking-wider text-[var(--muted)]">Coords</p>
              </div>
            </div>
          </div>
        </div>

        <Suspense fallback={<div className="glass-panel p-6 text-sm text-[var(--muted)]">Loading users...</div>}>
          <UsersClient initialUsers={users} availableRounds={rounds} currentUserRole={session.user.role} />
        </Suspense>
      </div>
    </DashboardShell>
  );
}
