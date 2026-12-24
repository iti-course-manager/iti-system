import { DashboardShell } from "@/components/layout/dashboard-shell";
import {
  ActionList,
  ActivityFeed,
  AtRiskTable,
  CertificateAnalyticsPanel,
  DataQualityWidget,
  DisqualificationBreakdown,
  ExamAnalyticsPanel,
  FinalizationHistory,
  FunnelCards,
  GradeDistribution,
  InterviewerScoreboard,
  InterviewFunnelBar,
  OpsStrip,
  ProfileGapsWidget,
  RoundHealthGrid,
  StaffCoveragePanel,
  type ActionItem,
} from "@/components/dashboard/dashboard-sections";
import { DashboardLiveRefresh } from "@/components/dashboard/dashboard-live-refresh";
import { ExportSnapshotButton } from "@/components/dashboard/export-snapshot-button";
import { RegistrationTrends } from "@/components/dashboard/registration-trends";
import { SyncHealthChip } from "@/components/dashboard/sync-health-chip";
import { getRequiredSession } from "@/lib/session";
import {
  readMainRegistrationSheet,
  readRegistrationHeaders,
} from "@/lib/googleSheets";
import { getDashboardOverview } from "@/lib/dashboardOverview";
import {
  bucketRegistrationsByWeek,
  classifyAssignmentEnd,
  computeCourseMix,
  computeDataQuality,
  computeInterviewScoreboard,
  computeOpsSummary,
  computeProfileGaps,
  computeStaffCoverage,
} from "@/lib/dashboardStats";
import { getQueueSummary } from "@/lib/sheetsWriteQueue";
import { getRecentActivity } from "@/lib/activityLogStore";
import { getFinalizedRounds } from "@/lib/finalizedRounds";
import { getInterviewAssignments } from "@/lib/interviewAssignments";
import { getSystemUsers } from "@/lib/users";
import { displayNameOf } from "@/lib/userProfile";
import { getExamAttempts } from "@/lib/examAttemptStore";
import { getAllCertificates } from "@/lib/certificateStore";
import { computeExamAnalytics, computeCertificateAnalytics } from "@/lib/examAnalytics";
import { AdminAnalytics } from "./admin-analytics";
import { AdminCockpitTabs } from "@/components/dashboard/admin-cockpit-tabs";
import Link from "next/link";

export default async function AdminDashboardPage() {
  const session = await getRequiredSession();
  if (!["admin", "system_admin"].includes(session.user.role)) {
    const { redirect } = await import("next/navigation");
    const { homePathForRole } = await import("@/lib/auth");
    redirect(homePathForRole(session.user.role));
  }

  const sheetId = process.env.MAIN_SPREADSHEET_ID;
  const [
    overview,
    allRows,
    headers,
    assignments,
    users,
    finalized,
    activity,
    examAttempts,
    certificates,
  ] = await Promise.all([
    getDashboardOverview(),
    sheetId
      ? readMainRegistrationSheet(sheetId).catch(() => [] as string[][])
      : Promise.resolve([] as string[][]),
    sheetId
      ? readRegistrationHeaders(sheetId).catch(() => [] as string[])
      : Promise.resolve([] as string[]),
    getInterviewAssignments().catch(() => []),
    getSystemUsers().catch(() => []),
    getFinalizedRounds().catch(() => []),
    getRecentActivity(15).catch(() => []),
    getExamAttempts().catch(() => []),
    getAllCertificates().catch(() => []),
  ]);

  const activeRounds = overview.rounds.filter((r) => !r.finalized);
  const finalizedRounds = overview.rounds.filter((r) => r.finalized);
  const trends = bucketRegistrationsByWeek(allRows.map((r) => r[0] ?? ""));
  const mix = computeCourseMix(allRows, headers);
  const quality = computeDataQuality(allRows, headers);
  const scoreboard = computeInterviewScoreboard(allRows, headers, assignments);
  const gaps = computeProfileGaps(
    users.map((u) => ({
      email: u.email,
      name: u.name,
      phone: u.phone,
      nationalId: u.nationalId,
      avatar: u.avatar,
    })),
  );
  const instructorNames: Record<string, string> = {};
  for (const u of users) {
    if (u.role === "instructor") {
      instructorNames[u.email.toLowerCase().trim()] = displayNameOf(u);
    }
  }
  const ops = computeOpsSummary({
    assignments,
    rounds: activeRounds,
    failedJobs: getQueueSummary().failed,
  });
  const coverage = computeStaffCoverage(
    users.map((u) => ({
      email: u.email,
      name: displayNameOf(u),
      role: u.role,
      assignedRounds: u.assignedRounds ?? [],
    })),
    overview.rounds.map((r) => r.name),
  );

  const examAnalytics = computeExamAnalytics(examAttempts);
  const certificateAnalytics = computeCertificateAnalytics(certificates);

  const actions: ActionItem[] = [];
  if (overview.funnel.unallocatedPass > 0) {
    actions.push({
      title: `${overview.funnel.unallocatedPass} interview-pass applicants waiting for a round`,
      detail: "Allocate them to a classroom before they go stale.",
      href: "/interviews",
      linkLabel: "Open interviews",
      urgent: true,
    });
  }
  for (const a of assignments) {
    const urgency = classifyAssignmentEnd(a.endDate);
    if (urgency === "noDate" || urgency === "ok") continue;
    actions.push({
      title:
        urgency === "expired"
          ? `Interview assignment for "${a.course}" ended ${a.endDate}`
          : `Interview assignment for "${a.course}" ends ${a.endDate}`,
      detail:
        urgency === "expired"
          ? "Triage leftover rows or delete the assignment."
          : "Triage closes within a week.",
      href: "/interviews",
      linkLabel: "Open interviews",
      urgent: urgency === "expired",
    });
    if (actions.length >= 6) break;
  }
  for (const r of activeRounds.filter((r) => r.total === 0).slice(0, 3)) {
    actions.push({
      title: `Round "${r.name}" has no students`,
      detail: "Allocate applicants to this round or remove the empty round tab.",
      href: `/classroom?round=${encodeURIComponent(r.name)}`,
      linkLabel: "Open round",
    });
  }
  for (const r of activeRounds.filter((r) => r.hasGrades).slice(0, 3)) {
    actions.push({
      title: `Round "${r.name}" has grades but isn't finalized`,
      detail: "Review totals and finalize to lock Final Grades.",
      href: `/grades?round=${encodeURIComponent(r.name)}`,
      linkLabel: "Review grades",
    });
  }
  for (const r of activeRounds.filter((r) => r.total > 0 && !r.hasAttendanceData).slice(0, 3)) {
    actions.push({
      title: `Round "${r.name}" has no attendance recorded`,
      detail: `${r.total} students enrolled, no Day columns filled yet.`,
      href: `/classroom?round=${encodeURIComponent(r.name)}`,
      linkLabel: "Take attendance",
    });
  }

  return (
    <DashboardShell role={session.user.role} name={session.user.name} title="Admin Control Panel">
      <DashboardLiveRefresh />
      {overview.loadError ? (
        <div className="mb-4 rounded-xl border border-amber-500/25 bg-amber-500/10 px-4 py-3 text-sm font-medium text-amber-300 animate-pop">
          Some Sheets reads failed — numbers below may be incomplete. Reload to retry.
        </div>
      ) : null}

      {/* High-Tech Command Center Telemetry Hero */}
      <div className="glass-panel hud-brackets mesh-crimson mb-5 p-4 sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-[var(--telemetry)]/30 bg-[var(--telemetry)]/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--telemetry)]">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
              COMMAND TELEMETRY // LIVE
            </div>
            <h2 className="mt-2 text-xl font-bold tracking-tight text-[var(--text)] sm:text-2xl">
              ITI Operations &amp; Program Overview
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link href="/admin/operations" className="btn-blood h-9 px-3.5 text-xs">
              Live Operations
            </Link>
            <Link href="/students/monitor" className="btn-ghost h-9 px-3.5 text-xs">
              Student Directory
            </Link>
            <Link href="/reports" className="btn-ghost h-9 px-3.5 text-xs">
              Reports Hub
            </Link>
            <ExportSnapshotButton rounds={overview.rounds} />
            <SyncHealthChip />
          </div>
        </div>

        <div className="mt-4 border-t border-[var(--border-subtle)] pt-3">
          <OpsStrip summary={ops} />
        </div>
      </div>

      <AdminCockpitTabs
        counts={{
          actions: actions.length,
          activeRounds: activeRounds.length,
          finalizedRounds: finalizedRounds.length,
        }}
        overview={
          <div className="space-y-6">
            <FunnelCards overview={overview} />
            <InterviewFunnelBar overview={overview} />
            <div>
              <h2 className="mb-3 font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-[var(--muted)]">
                Needs attention · {actions.length}
              </h2>
              <ActionList items={actions.slice(0, 6)} />
            </div>
            <ActivityFeed entries={activity} />
          </div>
        }
        rounds={
          <div className="space-y-6">
            <div>
              <h2 className="mb-3 font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-[var(--muted)]">
                Round health · {activeRounds.length} active
              </h2>
              <RoundHealthGrid
                rounds={activeRounds}
                emptyMessage="No active rounds. Allocate applicants from Interviews to create one."
              />
            </div>
            {finalizedRounds.length > 0 ? (
              <div className="space-y-4">
                <h2 className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-[var(--muted)]">
                  Finalized · {finalizedRounds.length}
                </h2>
                <RoundHealthGrid rounds={finalizedRounds} emptyMessage="No finalized rounds yet." />
                <GradeDistribution rounds={finalizedRounds} />
              </div>
            ) : null}
            <AtRiskTable rounds={activeRounds} />
            <DisqualificationBreakdown rounds={activeRounds} />
          </div>
        }
        staff={
          <div className="space-y-6">
            <div>
              <h2 className="mb-3 font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-[var(--muted)]">
                Registration momentum
              </h2>
              <RegistrationTrends buckets={trends} mix={mix} />
            </div>
            <InterviewerScoreboard board={scoreboard} instructorNames={instructorNames} />
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <DataQualityWidget quality={quality} />
              <ProfileGapsWidget gaps={gaps} />
            </div>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <StaffCoveragePanel coverage={coverage} />
              <FinalizationHistory rounds={finalized} />
            </div>
          </div>
        }
        exams={
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <ExamAnalyticsPanel rows={examAnalytics} />
            <CertificateAnalyticsPanel rows={certificateAnalytics} />
          </div>
        }
        demographics={
          <div>
            <h2 className="mb-3 font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-[var(--muted)]">
              Applicant demographics
            </h2>
            <AdminAnalytics
              data={allRows.map((row) => ({
                timestamp: row[0] || "",
                university: String(row[6] || ""),
                faculty: String(row[7] || ""),
                course: String(row[9] || ""),
              }))}
            />
          </div>
        }
      />
    </DashboardShell>
  );
}