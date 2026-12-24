import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  ClipboardCheck,
  GraduationCap,
  History,
  Inbox,
  ShieldCheck,
  Users,
} from "lucide-react";
import { StatCard } from "@/components/ui/stat-card";
import { StudentNameButton } from "@/components/student/student-profile-modal";
import { describeActivity, type ActivityEntry } from "@/lib/activityLog";
import {
  computeDisqualificationBreakdown,
  type DataQuality,
  type InterviewScoreboard,
  type OpsSummary,
  type ProfileGap,
} from "@/lib/dashboardStats";
import type { FinalizedRound } from "@/lib/finalized";
import type {
  DashboardOverview,
  OverviewRound,
} from "@/lib/dashboardOverview";
import type { StaffCoverage } from "@/lib/dashboardStats";
import type { ExamAnalyticsRow, CertificateAnalyticsRow } from "@/lib/examAnalytics";

export type ActionItem = {
  title: string;
  detail: string;
  href: string;
  linkLabel: string;
  urgent?: boolean;
};

/** Interview verdict segments (pass / waitlist / rejected / pending triage). */
export function InterviewFunnelBar({ overview }: { overview: DashboardOverview }) {
  const { funnel } = overview;
  const total = Math.max(funnel.total, 1);
  const segments = [
    { label: "Pass", value: funnel.interviewPass, className: "bg-emerald-500" },
    { label: "Waitlist", value: funnel.waitlist, className: "bg-amber-500" },
    { label: "Rejected", value: funnel.rejected, className: "bg-rose-700" },
    { label: "Pending", value: funnel.pending, className: "bg-zinc-600" },
  ];
  return (
    <div className="glass-panel animate-rise p-5">
      <h2 className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
        Interview verdicts · {funnel.total} applicants
      </h2>
      <div className="mt-3 flex h-4 w-full overflow-hidden rounded-full border border-white/10 bg-white/[0.03]">
        {segments.map((s) =>
          s.value > 0 ? (
            <div
              key={s.label}
              className={s.className}
              style={{ width: `${(s.value / total) * 100}%` }}
              title={`${s.label}: ${s.value}`}
            />
          ) : null,
        )}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5">
        {segments.map((s) => (
          <p key={s.label} className="flex items-center gap-2 text-[13px] text-zinc-400">
            <span className={`h-2.5 w-2.5 rounded-full ${s.className}`} />
            {s.label}
            <span className="font-mono font-bold tabular-nums text-zinc-100">{s.value}</span>
          </p>
        ))}
      </div>
    </div>
  );
}

/** Top-line pipeline: applicants → interview → classrooms → finalized. */
export function FunnelCards({ overview }: { overview: DashboardOverview }) {
  const { funnel } = overview;
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-6">
      <div className="lg:col-span-2">
        <StatCard
          label="Registered applicants"
          value={funnel.total}
          hint={`${funnel.interviewPass} interview-pass · ${funnel.allocated} allocated`}
          icon={Users}
          index={0}
          hero
          tone="crimson"
        />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 lg:col-span-4">
        <StatCard
          label="Allocation backlog"
          value={funnel.unallocatedPass}
          hint="Interview-pass, no round yet"
          icon={Inbox}
          index={1}
          tone={funnel.unallocatedPass > 0 ? "alert" : "ghost"}
        />
        <StatCard
          label="In classrooms"
          value={overview.inClassrooms}
          hint={`${overview.activeRoundCount} active rounds`}
          icon={ClipboardCheck}
          index={2}
          tone="ghost"
        />
        <StatCard
          label="Finalized rounds"
          value={overview.finalizedRoundCount}
          hint="Read-only in Final Grades"
          icon={GraduationCap}
          index={3}
          tone="ghost"
        />
      </div>
    </div>
  );
}

/** One card per round: live pass/active/disqualified + deep links. */
export function RoundHealthGrid({
  rounds,
  emptyMessage,
}: {
  rounds: OverviewRound[];
  emptyMessage: string;
}) {
  if (rounds.length === 0) {
    return (
      <div className="glass-panel animate-rise p-6 text-center">
        <p className="text-sm font-semibold text-zinc-200">No rounds to show</p>
        <p className="mt-1 text-[13px] text-zinc-500">{emptyMessage}</p>
      </div>
    );
  }
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
      {rounds.map((round, i) => (
        <article
          key={round.name}
          className="glass-panel hud-ring noise-overlay animate-rise relative overflow-hidden p-5"
          style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}
        >
          <div className="relative z-[2]">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="truncate text-[15px] font-bold text-zinc-100">
                  {round.name}
                </h3>
                <p className="mt-0.5 truncate text-xs text-zinc-500">
                  {round.course || "Course not set"}
                </p>
              </div>
              {round.finalized ? (
                <span className="shrink-0 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-emerald-300">
                  Finalized
                </span>
              ) : (
                <span className="shrink-0 rounded-full border border-rose-500/25 bg-rose-500/10 px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-rose-300">
                  {round.total} students
                </span>
              )}
            </div>

            <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg border border-emerald-500/15 bg-emerald-500/[0.06] px-2 py-2">
                <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-emerald-400/80">
                  Pass
                </dt>
                <dd className="mt-0.5 font-mono text-xl font-bold tabular-nums text-emerald-300">
                  {round.pass}
                </dd>
              </div>
              <div className="rounded-lg border border-white/10 bg-white/[0.03] px-2 py-2">
                <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-zinc-500">
                  Active
                </dt>
                <dd className="mt-0.5 font-mono text-xl font-bold tabular-nums text-zinc-100">
                  {round.active}
                </dd>
              </div>
              <div
                className={`rounded-lg border px-2 py-2 ${
                  round.disqualified > 0
                    ? "border-amber-500/20 bg-amber-500/[0.07]"
                    : "border-white/10 bg-white/[0.03]"
                }`}
              >
                <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-amber-400/80">
                  Disqual.
                </dt>
                <dd className="mt-0.5 font-mono text-xl font-bold tabular-nums text-amber-300">
                  {round.disqualified}
                </dd>
              </div>
            </dl>

            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t border-white/[0.06] pt-3 text-[12px] text-zinc-500">
              <span>
                Quiz avg{" "}
                <span className="font-mono font-bold tabular-nums text-zinc-200">
                  {round.averages.quizAvg ?? "—"}
                </span>
              </span>
              <span>
                Project avg{" "}
                <span className="font-mono font-bold tabular-nums text-zinc-200">
                  {round.averages.projectAvg ?? "—"}
                </span>
              </span>
              <span>
                Task avg{" "}
                <span className="font-mono font-bold tabular-nums text-zinc-200">
                  {round.averages.taskAvg ?? "—"}
                </span>
              </span>
              <span>
                Present{" "}
                <span className="font-mono font-bold tabular-nums text-zinc-200">
                  {round.averages.attendanceRate === null
                    ? "—"
                    : `${Math.round(round.averages.attendanceRate * 100)}%`}
                </span>
              </span>
            </div>

            {round.attendanceTrend.length > 0 ? (
              <div className="mt-3 border-t border-white/[0.06] pt-3">
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-zinc-600">
                  Attendance by day
                </p>
                <div className="mt-2 flex h-10 items-end gap-1">
                  {round.attendanceTrend.map((d) => (
                    <div
                      key={d.day}
                      className="flex-1 rounded-sm bg-rose-500/70"
                      style={{ height: `${Math.max(Math.round(d.rate * 100), 4)}%` }}
                      title={`${d.day}: ${d.present}/${d.total} present`}
                    />
                  ))}
                </div>
              </div>
            ) : null}

            <div className="mt-4 flex items-center gap-2">
              {round.finalized ? (
                <Link
                  href={`/grades?round=${encodeURIComponent(round.name)}`}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-semibold text-zinc-200 transition-colors hover:bg-white/[0.08]"
                >
                  View final grades <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              ) : (
                <>
                  <Link
                    href={`/classroom?round=${encodeURIComponent(round.name)}`}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-200 transition-colors hover:bg-rose-500/20"
                  >
                    Open classroom <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  <Link
                    href={`/grades?round=${encodeURIComponent(round.name)}`}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-semibold text-zinc-200 transition-colors hover:bg-white/[0.08]"
                  >
                    Grades <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </>
              )}
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}

/** "What needs me" list: each item links to the page that resolves it. */
export function ActionList({ items }: { items: ActionItem[] }) {
  if (items.length === 0) {
    return (
      <div className="glass-panel animate-rise p-6 text-center">
        <p className="text-sm font-semibold text-emerald-300">
          All clear — nothing needs attention.
        </p>
        <p className="mt-1 text-[13px] text-zinc-500">
          Backlogs, empty rounds, and unfinalized grades will appear here.
        </p>
      </div>
    );
  }
  return (
    <ul className="glass-panel hud-ring noise-overlay animate-rise divide-y divide-white/[0.06] overflow-hidden">
      {items.map((item) => (
        <li
          key={item.title}
          className="relative z-[2] flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex min-w-0 items-start gap-3">
            <span
              className={`mt-0.5 shrink-0 rounded-lg border p-2 ${
                item.urgent
                  ? "border-amber-500/25 bg-amber-500/10 text-amber-300"
                  : "border-white/10 bg-white/[0.04] text-zinc-300"
              }`}
            >
              <AlertTriangle className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-zinc-100">{item.title}</p>
              <p className="mt-0.5 text-[13px] text-zinc-500">{item.detail}</p>
            </div>
          </div>
          <Link
            href={item.href}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-semibold text-zinc-200 transition-colors hover:bg-white/[0.08]"
          >
            {item.linkLabel} <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Admin-only staffing gaps: role counts, idle instructors, bare rounds. */
export function StaffCoveragePanel({ coverage }: { coverage: StaffCoverage }) {
  const hasGaps =
    coverage.unassignedInstructors.length > 0 || coverage.uncoveredRounds.length > 0;
  return (
    <div className="glass-panel hud-ring noise-overlay animate-rise overflow-hidden p-5">
      <div className="relative z-[2] flex items-center justify-between gap-3">
        <h2 className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
          Staff coverage
        </h2>
        <Link
          href="/admin/users"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-300 hover:text-rose-200"
        >
          <ShieldCheck className="h-3.5 w-3.5" /> Manage users
        </Link>
      </div>
      <div className="relative z-[2] mt-3 flex flex-wrap gap-x-6 gap-y-1 text-[13px] text-zinc-400">
        <span>
          Admins <span className="font-mono font-bold tabular-nums text-zinc-100">{coverage.adminCount}</span>
        </span>
        <span>
          Instructors <span className="font-mono font-bold tabular-nums text-zinc-100">{coverage.instructorCount}</span>
        </span>
        <span>
          Coordinators <span className="font-mono font-bold tabular-nums text-zinc-100">{coverage.coordinatorCount}</span>
        </span>
      </div>
      {!hasGaps ? (
        <p className="relative z-[2] mt-3 text-[13px] text-emerald-300">
          Every round has staff and every instructor has a round.
        </p>
      ) : (
        <div className="relative z-[2] mt-3 space-y-1.5 text-[13px]">
          {coverage.unassignedInstructors.slice(0, 5).map((u) => (
            <p key={u.email} className="text-zinc-400">
              <span className="font-semibold text-amber-300">{u.name}</span> has no rounds assigned
            </p>
          ))}
          {coverage.uncoveredRounds.slice(0, 5).map((r) => (
            <p key={r} className="text-zinc-400">
              Round <span className="font-semibold text-amber-300">{r}</span> has no instructor or coordinator
            </p>
          ))}
        </div>
      )}
    </div>
  );
}

/** Who finalized what, when, and with which weights (admin-only). */
export function FinalizationHistory({ rounds }: { rounds: FinalizedRound[] }) {
  if (rounds.length === 0) return null;
  return (
    <section className="glass-panel hud-ring noise-overlay animate-rise overflow-hidden">
      <h2 className="relative z-[2] p-5 pb-0 font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
        Finalization history · {rounds.length}
      </h2>
      <ul className="relative z-[2] divide-y divide-white/[0.06] p-2">
        {rounds.map((r) => (
          <li
            key={r.round}
            className="flex flex-col gap-1 rounded-lg px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-zinc-100">{r.round}</p>
              <p className="text-xs text-zinc-500">
                {r.finalizedAt ? new Date(r.finalizedAt).toLocaleDateString() : "Unknown date"}
                {r.finalizedBy ? ` · by ${r.finalizedBy}` : ""}
                {r.weights
                  ? ` · att ×${r.weights.attendanceWeight} · bonus ×${r.weights.bonusMultiplier}`
                  : ""}
              </p>
            </div>
            <Link
              href={`/grades?round=${encodeURIComponent(r.round)}`}
              className="shrink-0 text-xs font-semibold text-rose-300 hover:text-rose-200"
            >
              View grades →
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Why disqualifications happen, tallied across the visible rounds. */
export function DisqualificationBreakdown({ rounds }: { rounds: OverviewRound[] }) {
  const breakdown = computeDisqualificationBreakdown(rounds);
  if (breakdown.total === 0) return null;
  const segments = [
    { label: "Absences", value: breakdown.absences, className: "bg-amber-500" },
    { label: "Missed tasks", value: breakdown.tasks, className: "bg-rose-500" },
    { label: "Quiz", value: breakdown.quiz, className: "bg-violet-500" },
    { label: "Project", value: breakdown.project, className: "bg-sky-500" },
    { label: "Min total", value: breakdown.minTotal, className: "bg-fuchsia-500" },
  ];
  return (
    <div className="glass-panel animate-rise p-5">
      <h2 className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
        Disqualification reasons · {breakdown.total} students
      </h2>
      <div className="mt-3 flex h-4 w-full overflow-hidden rounded-full border border-white/10 bg-white/[0.03]">
        {segments.map((s) =>
          s.value > 0 ? (
            <div
              key={s.label}
              className={s.className}
              style={{ width: `${(s.value / Math.max(breakdown.total, 1)) * 100}%` }}
              title={`${s.label}: ${s.value}`}
            />
          ) : null,
        )}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5">
        {segments.map((s) => (
          <p key={s.label} className="flex items-center gap-2 text-[13px] text-zinc-400">
            <span className={`h-2.5 w-2.5 rounded-full ${s.className}`} />
            {s.label}
            <span className="font-mono font-bold tabular-nums text-zinc-100">{s.value}</span>
          </p>
        ))}
      </div>
      <p className="mt-2 text-xs text-zinc-600">
        Multi-gate students count once in the total, per gate in the reasons.
      </p>
    </div>
  );
}

/** Percent-of-max grade bands for finalized rounds (stored weights only). */
export function GradeDistribution({ rounds }: { rounds: OverviewRound[] }) {
  const withHistogram = rounds.filter((r) => r.gradeHistogram);
  if (withHistogram.length === 0) return null;
  return (
    <div className="glass-panel hud-ring noise-overlay animate-rise overflow-hidden p-5">
      <h2 className="relative z-[2] font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
        Grade distribution · % of round max
      </h2>
      <div className="relative z-[2] mt-4 space-y-4">
        {withHistogram.map((r) => {
          const histogram = r.gradeHistogram!;
          const total = Math.max(histogram.evaluated, 1);
          return (
            <div key={r.name}>
              <div className="flex items-baseline justify-between gap-2">
                <p className="truncate text-sm font-semibold text-zinc-100">{r.name}</p>
                <p className="shrink-0 font-mono text-xs tabular-nums text-zinc-500">
                  max {histogram.max} · {histogram.evaluated} graded
                </p>
              </div>
              <div className="mt-2 flex h-6 w-full overflow-hidden rounded-lg border border-white/10 bg-white/[0.03]">
                {histogram.bands.map((b, i) => {
                  const shades = ["bg-zinc-600", "bg-amber-600", "bg-emerald-600", "bg-emerald-400"];
                  return b.count > 0 ? (
                    <div
                      key={b.label}
                      className={shades[i % shades.length]}
                      style={{ width: `${(b.count / total) * 100}%` }}
                      title={`${b.label}: ${b.count}`}
                    />
                  ) : null;
                })}
              </div>
              <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1">
                {histogram.bands.map((b) => (
                  <p key={b.label} className="font-mono text-[11px] tabular-nums text-zinc-500">
                    {b.label} <span className="font-bold text-zinc-300">{b.count}</span>
                  </p>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      <p className="relative z-[2] mt-3 text-xs text-zinc-600">
        Totals recomputed with each round&apos;s stored finalize weights; bonus excluded from the max.
      </p>
    </div>
  );
}

/** Registration contact hygiene (admin): counts + links, never the numbers. */
export function DataQualityWidget({ quality }: { quality: DataQuality }) {
  const issues =
    quality.invalidPhones + quality.invalidIds + quality.duplicateClusters;
  if (issues === 0) return null;
  return (
    <div className="glass-panel hud-ring noise-overlay animate-rise overflow-hidden p-5">
      <div className="relative z-[2] flex items-center justify-between gap-3">
        <h2 className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
          Data quality · {quality.total} applicants
        </h2>
        <Link
          href="/interviews"
          className="inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold text-rose-300 hover:text-rose-200"
        >
          Review in interviews <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
      <div className="relative z-[2] mt-3 space-y-1.5 text-[13px] text-zinc-400">
        {quality.invalidPhones > 0 ? (
          <p><span className="font-mono font-bold tabular-nums text-amber-300">{quality.invalidPhones}</span> invalid phone numbers</p>
        ) : null}
        {quality.invalidIds > 0 ? (
          <p><span className="font-mono font-bold tabular-nums text-amber-300">{quality.invalidIds}</span> invalid national IDs</p>
        ) : null}
        {quality.duplicateClusters > 0 ? (
          <p>
            <span className="font-mono font-bold tabular-nums text-amber-300">{quality.duplicateRows}</span> rows share{" "}
            <span className="font-mono font-bold tabular-nums text-amber-300">{quality.duplicateClusters}</span> phone numbers (possible re-registrations)
          </p>
        ) : null}
      </div>
    </div>
  );
}

/** Pass rates per interview assignment + per instructor. */
export function InterviewerScoreboard({
  board,
  instructorNames,
  ownEmail,
}: {
  board: InterviewScoreboard;
  instructorNames?: Record<string, string>;
  /** When set, scope to assignments carrying this instructor. */
  ownEmail?: string;
}) {
  const normalizedOwn = ownEmail?.toLowerCase().trim();
  const assignments = normalizedOwn
    ? board.assignments.filter((a) =>
        a.instructors.some((e) => e.toLowerCase().trim() === normalizedOwn),
      )
    : board.assignments;
  const instructors = normalizedOwn
    ? board.instructors.filter((i) => i.email === normalizedOwn)
    : board.instructors;
  if (assignments.length === 0) return null;

  const pct = (rate: number | null) => (rate === null ? "—" : `${Math.round(rate * 100)}%`);
  return (
    <div className="glass-panel hud-ring noise-overlay animate-rise overflow-hidden p-5">
      <h2 className="relative z-[2] font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
        Interviewer scoreboard · pass rate over triaged rows
      </h2>
      <div className="relative z-[2] mt-3 space-y-2">
        {assignments.slice(0, 6).map((a) => (
          <div key={a.assignmentId} className="flex flex-col gap-1 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-zinc-100">{a.course}</p>
              <p className="text-xs text-zinc-500">
                {a.scoped} in scope · {a.triaged} triaged
                {board.unattributed > 0 && !normalizedOwn ? ` · ${board.unattributed} unattributed overall` : ""}
              </p>
            </div>
            <p className="shrink-0 font-mono text-xl font-bold tabular-nums text-emerald-300">
              {pct(a.passRate)}
            </p>
          </div>
        ))}
      </div>
      {instructors.length > 0 ? (
        <div className="relative z-[2] mt-3 flex flex-wrap gap-x-5 gap-y-1 border-t border-white/[0.06] pt-3 text-[13px] text-zinc-400">
          {instructors.slice(0, 6).map((i) => (
            <span key={i.email}>
              {instructorNames?.[i.email] ?? i.email}{" "}
              <span className="font-mono font-bold tabular-nums text-zinc-100">{pct(i.passRate)}</span>
              <span className="text-zinc-600"> ({i.triaged})</span>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** Staff with profile fields still missing (admin-only, names + fields only). */
export function ProfileGapsWidget({ gaps }: { gaps: ProfileGap[] }) {
  if (gaps.length === 0) return null;
  const fieldLabel: Record<ProfileGap["missing"][number], string> = {
    name: "name",
    phone: "phone",
    nationalId: "national ID",
    avatar: "photo",
  };
  return (
    <div className="glass-panel hud-ring noise-overlay animate-rise overflow-hidden p-5">
      <div className="relative z-[2] flex items-center justify-between gap-3">
        <h2 className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
          Incomplete profiles · {gaps.length}
        </h2>
        <Link
          href="/admin/users"
          className="inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold text-rose-300 hover:text-rose-200"
        >
          Manage users <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
      <ul className="relative z-[2] mt-3 space-y-1.5 text-[13px] text-zinc-400">
        {gaps.slice(0, 6).map((g) => (
          <li key={g.email} className="truncate">
            <span className="font-semibold text-zinc-200">{g.name}</span>{" "}
            missing {g.missing.map((m) => fieldLabel[m]).join(", ")}
          </li>
        ))}
        {gaps.length > 6 ? (
          <li className="text-xs text-zinc-600">+ {gaps.length - 6} more</li>
        ) : null}
      </ul>
    </div>
  );
}

/** One-line ops state: deadlines, stale rounds, failed jobs. */
export function OpsStrip({ summary }: { summary: OpsSummary }) {
  const items: { label: string; href: string; urgent: boolean }[] = [];
  if (summary.expiredAssignments > 0) {
    items.push({
      label: `${summary.expiredAssignments} expired assignment${summary.expiredAssignments === 1 ? "" : "s"}`,
      href: "/interviews",
      urgent: true,
    });
  }
  if (summary.endingSoonAssignments > 0) {
    items.push({
      label: `${summary.endingSoonAssignments} ending within a week`,
      href: "/interviews",
      urgent: false,
    });
  }
  for (const r of summary.staleRounds.slice(0, 2)) {
    items.push({ label: `"${r}" takes no attendance yet`, href: `/classroom?round=${encodeURIComponent(r)}`, urgent: false });
  }
  for (const r of summary.emptyRounds.slice(0, 2)) {
    items.push({ label: `"${r}" is empty`, href: `/classroom?round=${encodeURIComponent(r)}`, urgent: false });
  }
  if (summary.failedJobs > 0) {
    items.push({
      label: `${summary.failedJobs} failed writes need re-run`,
      href: "/data-manager",
      urgent: true,
    });
  }
  if (items.length === 0) {
    return (
      <p className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 font-mono text-[11px] font-semibold text-emerald-300">
        Ops clear
      </p>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      {items.slice(0, 5).map((item) => (
        <Link
          key={item.label}
          href={item.href}
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[11px] font-semibold transition-colors ${
            item.urgent
              ? "border-amber-500/25 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20"
              : "border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.08]"
          }`}
        >
          {item.urgent ? <AlertTriangle className="h-3 w-3" /> : null}
          {item.label}
        </Link>
      ))}
    </div>
  );
}

/** Latest team actions, newest first (page pre-filters by visibility). */
export function ActivityFeed({ entries }: { entries: ActivityEntry[] }) {
  if (entries.length === 0) return null;
  return (
    <section className="glass-panel hud-ring noise-overlay animate-rise overflow-hidden">
      <h2 className="relative z-[2] p-5 pb-0 font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
        Recent activity
      </h2>
      <ul className="relative z-[2] divide-y divide-white/[0.06] p-2">
        {entries.map((e, i) => (
          <li key={`${e.at}-${e.action}-${i}`} className="flex items-start gap-3 rounded-lg px-3 py-2.5">
            <span className="mt-0.5 shrink-0 rounded-lg border border-white/10 bg-white/[0.04] p-2 text-zinc-300">
              <History className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-zinc-100">{describeActivity(e)}</p>
              <p className="mt-0.5 truncate text-xs text-zinc-500">
                {e.at ? new Date(e.at).toLocaleString() : ""}
                {e.detail ? ` · ${e.detail}` : ""}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Flattened at-risk students across rounds (capped for readability). */
export function AtRiskTable({
  rounds,
  cap = 20,
}: {
  rounds: OverviewRound[];
  cap?: number;
}) {
  const rows = rounds.flatMap((r) =>
    r.atRisk.map((s) => ({ round: r.name, ...s })),
  );
  if (rows.length === 0) return null;
  const shown = rows.slice(0, cap);
  return (
    <section className="glass-panel hud-ring noise-overlay animate-rise overflow-hidden">
      <h2 className="relative z-[2] p-5 pb-0 font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
        At-risk students · {rows.length}
      </h2>
      <ul className="relative z-[2] divide-y divide-white/[0.06] p-2">
        {shown.map((s, i) => (
          <li
            key={`${s.round}-${s.name}-${i}`}
            className="flex flex-col gap-1 rounded-lg px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="min-w-0">
              <StudentNameButton
                name={s.name}
                phone={s.phone ?? ""}
                profileToken={s.profileToken}
                className="truncate text-sm font-semibold text-zinc-100"
              />
              <p className="text-xs text-zinc-500">
                {s.round} · {s.reasons.join("; ")}
              </p>
            </div>
            <Link
              href={`/classroom?round=${encodeURIComponent(s.round)}`}
              className="shrink-0 text-xs font-semibold text-rose-300 hover:text-rose-200"
            >
              Open round →
            </Link>
          </li>
        ))}
      </ul>
      {rows.length > cap ? (
        <p className="relative z-[2] px-5 pb-4 text-xs text-zinc-500">
          + {rows.length - cap} more — open each round for the full list.
        </p>
      ) : null}
    </section>
  );
}


export function ExamAnalyticsPanel({ rows }: { rows: ExamAnalyticsRow[] }) {
  return (
    <div className="glass-panel animate-rise overflow-hidden p-5">
      <h2 className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
        Exam / quiz outcomes
      </h2>
      <p className="mt-1 text-xs text-zinc-500">Submitted and graded attempts by course and quiz version.</p>
      {rows.length === 0 ? (
        <p className="mt-4 text-sm text-zinc-500">No submitted exam attempts yet.</p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="min-w-full text-left text-[13px]">
            <thead className="text-zinc-500">
              <tr className="border-b border-white/10">
                <th className="py-2 pr-3 font-semibold">Course</th>
                <th className="py-2 pr-3 font-semibold">Variant</th>
                <th className="py-2 pr-3 font-semibold">Attempts</th>
                <th className="py-2 pr-3 font-semibold">Pass rate</th>
                <th className="py-2 font-semibold">Avg score</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {rows.map((row) => (
                <tr key={row.key}>
                  <td className="py-2 pr-3 font-medium text-zinc-200">{row.course}</td>
                  <td className="py-2 pr-3 font-mono text-xs text-rose-300">{row.variant}</td>
                  <td className="py-2 pr-3 tabular-nums text-zinc-300">{row.attempts}</td>
                  <td className="py-2 pr-3">
                    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${row.passRate >= 70 ? "bg-emerald-500/15 text-emerald-300" : row.passRate >= 40 ? "bg-amber-500/15 text-amber-300" : "bg-rose-500/15 text-rose-300"}`}>
                      {row.passRate}%
                    </span>
                  </td>
                  <td className="py-2 tabular-nums text-zinc-300">{row.averageScore}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function CertificateAnalyticsPanel({ rows }: { rows: CertificateAnalyticsRow[] }) {
  const totalIssued = rows.reduce((s, r) => s + r.issued, 0);
  const totalRevoked = rows.reduce((s, r) => s + r.revoked, 0);
  return (
    <div className="glass-panel animate-rise overflow-hidden p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
            Certificates
          </h2>
          <p className="mt-1 text-xs text-zinc-500">Issued and revoked records by course.</p>
        </div>
        <div className="text-right text-xs text-zinc-400">
          <div><span className="font-semibold text-emerald-300 tabular-nums">{totalIssued}</span> issued</div>
          <div><span className="font-semibold text-rose-300 tabular-nums">{totalRevoked}</span> revoked</div>
        </div>
      </div>
      {rows.length === 0 ? (
        <p className="mt-4 text-sm text-zinc-500">No certificates issued yet.</p>
      ) : (
        <div className="mt-4 space-y-2">
          {rows.map((row) => {
            const total = row.issued + row.revoked;
            const issuedPct = total > 0 ? (row.issued / total) * 100 : 0;
            return (
              <div key={row.course} className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2">
                <div className="flex items-center justify-between gap-3 text-[13px]">
                  <span className="font-medium text-zinc-200">{row.course}</span>
                  <span className="text-xs text-zinc-400">
                    <span className="text-emerald-300 tabular-nums">{row.issued}</span> issued · <span className="text-rose-300 tabular-nums">{row.revoked}</span> revoked
                  </span>
                </div>
                <div className="mt-2 flex h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
                  <div className="bg-emerald-500" style={{ width: `${issuedPct}%` }} />
                  <div className="bg-rose-500" style={{ width: `${100 - issuedPct}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
