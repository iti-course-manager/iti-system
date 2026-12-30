import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getRequiredSession } from "@/lib/session";
import { listSyncTabState } from "@/lib/syncStateStore";
import { DbSyncPanel } from "./db-sync-panel";

export default async function DbSyncPage() {
  const session = await getRequiredSession();
  const role = session.user.role;
  const isSystemAdmin = role === "system_admin";

  if (!isSystemAdmin) {
    return (
      <DashboardShell role={role} name={session.user.name} title="DB Sync">
        <div className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-4 py-3 text-sm font-medium text-rose-300">
          System admin access required.
        </div>
      </DashboardShell>
    );
  }

  return (
    <DashboardShell role={role} name={session.user.name} title="DB Sync">
      <div className="space-y-5">
        <div className="glass-panel hud-brackets mesh-crimson p-5">
          <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-[var(--telemetry)]">
            DATABASE ENGINE // SHEETS MIRROR
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--text)]">
            Database ↔ Sheets Sync
          </h1>
          <p className="mt-1 text-xs text-[var(--muted)]">
            Manage backups between the live primary database and the Google Sheets backup mirror, and monitor sync status.
          </p>
        </div>
        <DbSyncPanel
          dbPath={process.env.DB_PATH || "./data/iti.db.json"}
          syncState={await listSyncTabState().catch(() => [])}
        />
      </div>
    </DashboardShell>
  );
}
