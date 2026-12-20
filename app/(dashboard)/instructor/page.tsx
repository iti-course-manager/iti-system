import Link from "next/link";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import {
  ActionList,
  ActivityFeed,
  AtRiskTable,
  DisqualificationBreakdown,
  InterviewerScoreboard,
  RoundHealthGrid,
  type ActionItem,
} from "@/components/dashboard/dashboard-sections";
import { DashboardLiveRefresh } from "@/components/dashboard/dashboard-live-refresh";
import { ExportSnapshotButton } from "@/components/dashboard/export-snapshot-button";
import { StatCard } from "@/components/ui/stat-card";
import { getRequiredSession } from "@/lib/session";
import { getDashboardOverview } from "@/lib/dashboardOverview";
import { computeInterviewScoreboard } from "@/lib/dashboardStats";
import { getRecentActivity } from "@/lib/activityLogStore";
import {
  readMainRegistrationSheet,
  readRegistrationHeaders,
} from "@/lib/googleSheets";
import {
  getAssignmentsForInstructor,
  getInterviewAssignments,
} from "@/lib/interviewAssignments";
import { ClipboardList, Filter, Users } from "lucide-react";

export default async function InstructorDashboardPage() {
  const session = await getRequiredSession();
  const role = session.user.role;
  if (role !== "instructor" && !["admin", "system_admin"].includes(role)) {
    const { redirect } = await import("next/navigation");
    const { homePathForRole } = await import("@/lib/auth");
    redirect(homePathForRole(role));
  }

  const isAdmin = ["admin", "system_admin"].includes(role);
  const assigned = isAdmin ? null : (session.user.assignedRounds ?? []);

  const sheetId = process.env.MAIN_SPREADSHEET_ID;
  const [overview, allAssignments, activity, allRows, headers] = await Promise.all([
    getDashboardOverview(
      isAdmin ? null : assigned!.length > 0 ? assigned : [],
      { canViewContact: isAdmin, viewerEmail: session.user.email || "" },
    ),
    getInterviewAssignments().catch(() => []),
    getRecentActivity(15).catch(() => []),
    sheetId
      ? readMainRegistrationSheet(sheetId).catch(() => [] as string[][])
      : Promise.resolve([] as string[][]),
    sheetId
      ? readRegistrationHeaders(sheetId).catch(() => [] as string[])
      : Promise.resolve([] as string[]),
  ]);
  const scoreboard = computeInterviewScoreboard(allRows, headers, allAssignments);
  const visibleRounds = new Set(isAdmin ? overview.rounds.map((r) => r.name) : (assigned ?? []));
  const myActivity = isAdmin
    ? activity
    : activity
        .filter((e) => e.round && visibleRounds.has(e.round))
        .map((e) => ({ ...e, actor: "" }));
  const myAssignments = isAdmin
    ? allAssignments
    : getAssignmentsForInstructor(allAssignments, session.user.email || "");

  const activeRounds = overview.rounds.filter((r) => !r.finalized);
  const atRiskCount = activeRounds.reduce((sum, r) => sum + r.atRisk.length, 0);

  const actions: ActionItem[] = [];
  if (myAssignments.length > 0) {
    actions.push({
      title: `${myAssignments.length} interview assignment${myAssignments.length === 1 ? "" : "s"} waiting`,
      detail: myAssignments
        .slice(0, 2)
        .map((a) => a.course)
        .join(" · "),
      href: "/interviews",
      linkLabel: "Triage interviews",
      urgent: true,
    });
  }
  for (const r of activeRounds
    .filter((r) => r.total > 0 && !r.hasAttendanceData)
    .slice(0, 2)) {
    actions.push({
      title: `Round "${r.name}" has no attendance recorded`,
      detail: `${r.total} students enrolled, no Day columns filled yet.`,
      href: `/classroom?round=${encodeURIComponent(r.name)}`,
      linkLabel: "Take attendance",
    });
  }
  for (const r of activeRounds.filter((r) => r.hasGrades).slice(0, 2)) {
    actions.push({
      title: `Round "${r.name}" has grades ready to review`,
      detail: "Check totals in Final Grades before the admin finalizes.",
      href: `/grades?round=${encodeURIComponent(r.name)}`,
      linkLabel: "Review grades",
    });
  }

  const showEmpty =
    !isAdmin && assigned!.length === 0 && myAssignments.length === 0;

  return (
    <DashboardShell role={session.user.role} name={session.user.name} title="Instructor Dashboard">
      <DashboardLiveRefresh />
      {showEmpty ? (
        <div className="glass-panel animate-rise p-6 text-center">
          <p className="text-sm font-semibold text-zinc-200">Nothing assigned yet</p>
          <p className="mt-1 text-[13px] text-zinc-500">
            Ask an admin for classroom rounds or interview assignments — they will appear here.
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
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div>
                <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-[var(--telemetry)]">
                  INSTRUCTOR TELEMETRY // WORKSPACE
                </p>
                <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--text)]">
                  Teaching &amp; Triage Overview
                </h1>
                <p className="mt-1 text-xs text-[var(--muted)]">
                  Track your assigned rounds, attendance readiness, at-risk students, and interview queues.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Link href="/classroom" className="btn-blood h-9 px-3.5 text-xs">
                  Open Classrooms
                </Link>
                <Link href="/courses" className="btn-ghost h-9 px-3.5 text-xs">
                  Courses
                </Link>
                <Link href="/interviews" className="btn-ghost h-9 px-3.5 text-xs">
                  Interviews
                </Link>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <StatCard
              label="My students"
              value={overview.inClassrooms}
              hint={`${activeRounds.length} classroom round${activeRounds.length === 1 ? "" : "s"}`}
              icon={Users}
              index={0}
              hero
              tone="crimson"
            />
            <StatCard
              label="Interview assignments"
              value={myAssignments.length}
              hint={
                myAssignments.length > 0
                  ? myAssignments.slice(0, 2).map((a) => a.course).join(" · ")
                  : "No triage queue"
              }
              icon={Filter}
              index={1}
              tone={myAssignments.length > 0 ? "alert" : "ghost"}
            />
            <StatCard
              label="At-risk students"
              value={atRiskCount}
              hint={
                activeRounds.length > 0
                  ? activeRounds.map((r) => r.name).slice(0, 2).join(" · ")
                  : "No rounds"
              }
              icon={ClipboardList}
              index={2}
              tone={atRiskCount > 0 ? "alert" : "ghost"}
            />
          </div>

          <div className="mt-6">
            <h2 className="mb-3 font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
              Up next · {actions.length}
            </h2>
            <ActionList items={actions.slice(0, 6)} />
          </div>

          {myAssignments.length > 0 ? (
            <div className="mt-6">
              <h2 className="mb-3 font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
                Interview queue
              </h2>
              <ul className="glass-panel divide-y divide-white/[0.06] overflow-hidden">
                {myAssignments.slice(0, 5).map((a) => (
                  <li key={a.id} className="flex flex-col gap-1 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-zinc-100">{a.course}</p>
                      <p className="mt-0.5 text-[13px] text-zinc-500">
                        {[a.startDate, a.endDate].filter(Boolean).join(" → ") || "No date window"}
                        {[a.university, a.faculty].filter(Boolean).length > 0
                          ? ` · ${[a.university, a.faculty].filter(Boolean).join(" / ")}`
                          : ""}
                      </p>
                    </div>
                    <Link
                      href="/interviews"
                      className="shrink-0 text-xs font-semibold text-rose-300 hover:text-rose-200"
                    >
                      Triage →
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="mt-6">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
                My rounds
              </h2>
              <ExportSnapshotButton rounds={overview.rounds} />
            </div>
            <RoundHealthGrid
              rounds={overview.rounds}
              emptyMessage="No classroom rounds assigned."
            />
          </div>

          <div className="mt-6">
            <AtRiskTable rounds={activeRounds} />
          </div>

          <div className="mt-6">
            <DisqualificationBreakdown rounds={activeRounds} />
          </div>

          <div className="mt-6">
            <InterviewerScoreboard
              board={scoreboard}
              ownEmail={isAdmin ? undefined : session.user.email || undefined}
            />
          </div>

          <div className="mt-6">
            <ActivityFeed entries={myActivity} />
          </div>
        </>
      )}
    </DashboardShell>
  );
}
