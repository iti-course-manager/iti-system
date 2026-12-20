import { DashboardShell } from "@/components/layout/dashboard-shell";
import {
  ActionList,
  ActivityFeed,
  AtRiskTable,
  DisqualificationBreakdown,
  RoundHealthGrid,
  type ActionItem,
} from "@/components/dashboard/dashboard-sections";
import { DashboardLiveRefresh } from "@/components/dashboard/dashboard-live-refresh";
import { ExportSnapshotButton } from "@/components/dashboard/export-snapshot-button";
import { StatCard } from "@/components/ui/stat-card";
import { getRequiredSession } from "@/lib/session";
import { getDashboardOverview } from "@/lib/dashboardOverview";
import { getRecentActivity } from "@/lib/activityLogStore";
import { ClipboardList, Users } from "lucide-react";

export default async function CoordinatorDashboardPage() {
  const session = await getRequiredSession();
  const assigned = session.user.assignedRounds ?? [];

  const [overview, activity] = await Promise.all([
    getDashboardOverview(assigned.length > 0 ? assigned : [], {
      canViewContact: false,
      viewerEmail: session.user.email || "",
    }),
    getRecentActivity(15).catch(() => []),
  ]);
  const allowed = new Set(assigned);
  const myActivity = activity
    .filter((e) => e.round && allowed.has(e.round))
    .map((e) => ({ ...e, actor: "" }));
  const activeRounds = overview.rounds.filter((r) => !r.finalized);
  const atRiskCount = activeRounds.reduce((sum, r) => sum + r.atRisk.length, 0);

  const actions: ActionItem[] = [];
  for (const r of activeRounds.filter((r) => r.total === 0).slice(0, 3)) {
    actions.push({
      title: `Round "${r.name}" has no students yet`,
      detail: "Ask an admin to allocate applicants to this round.",
      href: `/classroom?round=${encodeURIComponent(r.name)}`,
      linkLabel: "Open round",
    });
  }
  for (const r of activeRounds
    .filter((r) => r.total > 0 && !r.hasAttendanceData)
    .slice(0, 3)) {
    actions.push({
      title: `Round "${r.name}" has no attendance recorded`,
      detail: `${r.total} students enrolled, no Day columns filled yet.`,
      href: `/classroom?round=${encodeURIComponent(r.name)}`,
      linkLabel: "Take attendance",
    });
  }
  if (atRiskCount > 0) {
    const top = activeRounds.find((r) => r.atRisk.length > 0);
    if (top) {
      actions.push({
        title: `${atRiskCount} at-risk students across your rounds`,
        detail: `e.g. ${top.atRisk[0].name} (${top.name}): ${top.atRisk[0].reasons.join("; ")}.`,
        href: `/classroom?round=${encodeURIComponent(top.name)}`,
        linkLabel: "Review round",
        urgent: true,
      });
    }
  }

  return (
    <DashboardShell role={session.user.role} name={session.user.name} title="Coordinator Dashboard">
      <DashboardLiveRefresh />
      {assigned.length === 0 ? (
        <div className="glass-panel animate-rise p-6 text-center">
          <p className="text-sm font-semibold text-zinc-200">No rounds assigned yet</p>
          <p className="mt-1 text-[13px] text-zinc-500">
            Ask an admin to assign you to classroom rounds — they will appear here.
          </p>
        </div>
      ) : (
        <>
          {overview.loadError ? (
            <div className="mb-4 rounded-xl border border-amber-500/25 bg-amber-500/10 px-4 py-3 text-sm font-medium text-amber-300 animate-pop">
              Some Sheets reads failed — numbers below may be incomplete. Reload to retry.
            </div>
          ) : null}

          <div className="glass-panel hud-brackets mesh-crimson mb-5 p-5">
            <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-[var(--telemetry)]">
              COORDINATOR TELEMETRY // ASSIGNED ROUNDS
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--text)]">
              Round Coordination Console
            </h1>
            <p className="mt-1 text-xs text-[var(--muted)]">
              Monitor attendance progress, at-risk alerts, and live round status across your assigned cohorts.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <StatCard
              label="My students"
              value={overview.inClassrooms}
              hint={`${activeRounds.length} assigned round${activeRounds.length === 1 ? "" : "s"}`}
              icon={Users}
              index={0}
              hero
              tone="crimson"
            />
            <StatCard
              label="My rounds"
              value={activeRounds.length}
              hint={
                activeRounds.length > 0
                  ? activeRounds.map((r) => r.name).slice(0, 3).join(" · ") +
                    (activeRounds.length > 3 ? ` +${activeRounds.length - 3} more` : "")
                  : "No active rounds"
              }
              icon={ClipboardList}
              index={1}
              tone={atRiskCount > 0 ? "alert" : "ghost"}
            />
          </div>

          <div className="mt-6">
            <h2 className="mb-3 font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
              Needs attention · {actions.length}
            </h2>
            <ActionList items={actions.slice(0, 6)} />
          </div>

          <div className="mt-6">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
                My rounds
              </h2>
              <ExportSnapshotButton rounds={overview.rounds} />
            </div>
            <RoundHealthGrid
              rounds={overview.rounds}
              emptyMessage="Your assigned rounds were finalized or removed."
            />
          </div>

          <div className="mt-6">
            <AtRiskTable rounds={activeRounds} />
          </div>

          <div className="mt-6">
            <DisqualificationBreakdown rounds={activeRounds} />
          </div>

          <div className="mt-6">
            <ActivityFeed entries={myActivity} />
          </div>
        </>
      )}
    </DashboardShell>
  );
}
