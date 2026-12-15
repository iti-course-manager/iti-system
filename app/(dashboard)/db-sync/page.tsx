import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getRequiredSession } from "@/lib/session";
import { DbSyncPanel } from "./db-sync-panel";

export default async function DbSyncPage() {
  const session = await getRequiredSession();
  const role = session.user.role;
  const isAdmin = ["admin", "system_admin"].includes(role);

  if (!isAdmin) {
    return (
      <DashboardShell role={role} name={session.user.name} title="DB Sync">
        <div className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-4 py-3 text-sm font-medium text-rose-300">
          Admin or system_admin access required.
        </div>
      </DashboardShell>
    );
  }

  return (
    <DashboardShell role={role} name={session.user.name} title="DB Sync">
      <DbSyncPanel />
    </DashboardShell>
  );
}
