"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Filter,
  GraduationCap,
  Layers,
  RefreshCw,
  Search,
  Sparkles,
  Users,
} from "lucide-react";
import type { StoredInterviewSlot } from "@/lib/interviewScheduleStore";
import type { InterviewAssignment } from "@/lib/interviewAssignments";
import type { ActivityEntry } from "@/lib/activityLog";

export type ActiveRoundSummary = {
  round: string;
  totalStudents: number;
  passReady: number;
  active: number;
  disqualified: number;
};

export type PendingExamTask = {
  attemptId: string;
  applicantName: string;
  course: string;
  quizId: string;
  score: number;
  maxScore: number;
  submittedAt: string;
  screenChanges: number;
};

type OpsTab = "overview" | "rounds" | "interviews" | "tasks" | "activity";

const TABS: { id: OpsTab; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "rounds", label: "Active Rounds" },
  { id: "interviews", label: "Interview Slots" },
  { id: "tasks", label: "Pending Tasks" },
  { id: "activity", label: "Activity Feed" },
];

function formatDateTime(iso: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function actionBadge(action: string) {
  const map: Record<string, { label: string; cls: string }> = {
    finalize: { label: "Finalized", cls: "border-emerald-500/30 bg-emerald-500/15 text-emerald-300" },
    unfinalize: { label: "Reopened", cls: "border-amber-500/30 bg-amber-500/15 text-amber-300" },
    allocate: { label: "Allocated", cls: "border-sky-500/30 bg-sky-500/15 text-sky-300" },
    kick: { label: "Removed", cls: "border-rose-500/30 bg-rose-500/15 text-rose-300" },
    "interview-status": { label: "Interview", cls: "border-violet-500/30 bg-violet-500/15 text-violet-300" },
  };
  const info = map[action] ?? {
    label: action,
    cls: "border-white/10 bg-white/[0.05] text-zinc-300",
  };
  return (
    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${info.cls}`}>
      {info.label}
    </span>
  );
}

export function OperationsClient({
  activeRounds,
  totalActiveRoundsCount,
  finalizedCount,
  slots,
  assignments,
  pendingExams,
  totalPendingExamsCount,
  activities,
}: {
  activeRounds: ActiveRoundSummary[];
  totalActiveRoundsCount?: number;
  finalizedCount: number;
  slots: StoredInterviewSlot[];
  assignments: InterviewAssignment[];
  pendingExams: PendingExamTask[];
  totalPendingExamsCount?: number;
  activities: ActivityEntry[];
}) {
  const router = useRouter();
  const [tab, setTab] = useState<OpsTab>("overview");
  const [query, setQuery] = useState("");
  const [isRefreshing, startRefresh] = useTransition();

  const q = query.trim().toLowerCase();

  const openSlots = useMemo(
    () => slots.filter((s) => s.status === "open"),
    [slots],
  );

  const filteredRounds = useMemo(
    () => activeRounds.filter((r) => !q || r.round.toLowerCase().includes(q)),
    [activeRounds, q],
  );

  const filteredSlots = useMemo(
    () =>
      slots.filter(
        (s) =>
          !q ||
          s.course.toLowerCase().includes(q) ||
          s.roundName.toLowerCase().includes(q) ||
          s.status.toLowerCase().includes(q),
      ),
    [slots, q],
  );

  const filteredExams = useMemo(
    () =>
      pendingExams.filter(
        (e) =>
          !q ||
          e.applicantName.toLowerCase().includes(q) ||
          e.course.toLowerCase().includes(q),
      ),
    [pendingExams, q],
  );

  const filteredAssignments = useMemo(
    () =>
      assignments.filter(
        (a) =>
          !q ||
          a.course.toLowerCase().includes(q) ||
          a.instructors.some((i) => i.toLowerCase().includes(q)) ||
          a.university.toLowerCase().includes(q),
      ),
    [assignments, q],
  );

  const filteredActivities = useMemo(
    () =>
      activities.filter(
        (a) =>
          !q ||
          a.actor.toLowerCase().includes(q) ||
          a.action.toLowerCase().includes(q) ||
          a.round.toLowerCase().includes(q) ||
          a.detail.toLowerCase().includes(q),
      ),
    [activities, q],
  );

  const totalActiveStudents = useMemo(
    () => activeRounds.reduce((acc, r) => acc + r.totalStudents, 0),
    [activeRounds],
  );

  const roundCountTotal = totalActiveRoundsCount ?? activeRounds.length;
  const pendingExamsTotal = totalPendingExamsCount ?? pendingExams.length;
  const totalPendingTasks = pendingExamsTotal + assignments.length;

  const handleRefresh = () => {
    startRefresh(() => {
      router.refresh();
    });
  };

  return (
    <div className="space-y-6">
      {/* Top Hero Bar */}
      <div className="glass-panel hud-brackets mesh-crimson relative overflow-hidden p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
              <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
              Live Operations Center
            </div>
            <h2 className="mt-2 text-2xl font-bold tracking-tight text-[var(--text)] sm:text-3xl">
              Ongoing Events &amp; Tasks
            </h2>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-[var(--muted)] sm:text-sm">
              Real-time overview of active classroom rounds, scheduled interview slots, instructor assignments,
              exams pending manual review, and recent system activity.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isRefreshing}
              onClick={handleRefresh}
              className="btn-ghost h-10 px-4 text-xs disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
              {isRefreshing ? "Refreshing…" : "Refresh Live Data"}
            </button>
            <Link href="/interviews/schedule" className="btn-blood h-10 px-4 text-xs">
              <CalendarClock className="h-3.5 w-3.5" />
              Manage Slots
            </Link>
          </div>
        </div>
      </div>

      {/* KPI Bento Strip */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <motion.button
          type="button"
          whileHover={{ y: -2 }}
          onClick={() => setTab("rounds")}
          className="glass-panel hud-ring p-4 text-left"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
              Active Rounds
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-itiAccent/15 text-[var(--theme-accent)]">
              <Layers className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 font-mono text-3xl font-bold tabular-nums text-[var(--text)]">
            {roundCountTotal}
          </p>
          <p className="mt-1 text-xs text-[var(--muted)]">
            {roundCountTotal > activeRounds.length
              ? `Showing ${activeRounds.length} · `
              : ""}
            {totalActiveStudents} enrolled · {finalizedCount} finalized
          </p>
        </motion.button>

        <motion.button
          type="button"
          whileHover={{ y: -2 }}
          onClick={() => setTab("interviews")}
          className="glass-panel hud-ring p-4 text-left"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
              Open Interview Slots
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400">
              <CalendarClock className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 font-mono text-3xl font-bold tabular-nums text-[var(--text)]">
            {openSlots.length}
          </p>
          <p className="mt-1 text-xs text-[var(--muted)]">
            {slots.length} total scheduled slots
          </p>
        </motion.button>

        <motion.button
          type="button"
          whileHover={{ y: -2 }}
          onClick={() => setTab("tasks")}
          className="glass-panel hud-ring p-4 text-left"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
              Active Tasks
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
              <ClipboardCheck className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 font-mono text-3xl font-bold tabular-nums text-[var(--text)]">
            {totalPendingTasks}
          </p>
          <p className="mt-1 text-xs text-[var(--muted)]">
            {pendingExamsTotal} exam review(s) · {assignments.length} assignment(s)
          </p>
        </motion.button>

        <motion.button
          type="button"
          whileHover={{ y: -2 }}
          onClick={() => setTab("activity")}
          className="glass-panel hud-ring p-4 text-left"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
              Recent Events
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
              <Activity className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 font-mono text-3xl font-bold tabular-nums text-[var(--text)]">
            {activities.length}
          </p>
          <p className="mt-1 text-xs text-[var(--muted)]">
            Latest actions across the system
          </p>
        </motion.button>
      </div>

      {/* Dynamic Filter Tabs + Search */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="tablist"
          aria-label="Operations sections"
          className="isolate inline-flex flex-wrap gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--panel)] p-1"
        >
          {TABS.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(t.id)}
                className={`relative rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                  active ? "text-[var(--theme-accent)]" : "text-[var(--muted)] hover:text-[var(--text)]"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="ops-tab-pill"
                    transition={{ type: "spring", stiffness: 420, damping: 32 }}
                    className="absolute inset-0 -z-10 rounded-lg bg-itiAccent/15 ring-1 ring-inset ring-itiAccent/30"
                  />
                )}
                {t.label}
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]" />
          <input
            type="text"
            aria-label="Filter operations"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter rounds, slots, tasks, events…"
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--panel)] py-2 pl-9 pr-3 text-xs text-[var(--text)] outline-none transition-colors placeholder:text-[var(--muted)] focus:border-itiAccent"
          />
        </div>
      </div>

      {/* Active Rounds Section */}
      {(tab === "overview" || tab === "rounds") && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-[var(--text)]">
              <Layers className="h-4 w-4 text-[var(--theme-accent)]" />
              Active Classroom Rounds ({filteredRounds.length})
            </h2>
            <Link href="/classroom" className="text-xs font-semibold text-[var(--theme-accent)] hover:underline">
              Open Classrooms →
            </Link>
          </div>

          {filteredRounds.length === 0 ? (
            <div className="glass-panel p-6 text-center text-xs text-[var(--muted)]">
              No active rounds match your filter.
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {filteredRounds.map((r) => {
                const passPct = r.totalStudents > 0 ? Math.round((r.passReady / r.totalStudents) * 100) : 0;
                return (
                  <div key={r.round} className="glass-panel hud-ring flex flex-col justify-between p-4">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="truncate text-sm font-bold text-[var(--text)]" title={r.round}>
                          {r.round}
                        </h3>
                        <span className="inline-flex shrink-0 items-center rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                          Active
                        </span>
                      </div>
                      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                        <div className="rounded-lg border border-[var(--border-subtle)] bg-white/[0.02] p-2">
                          <p className="font-mono text-base font-bold text-[var(--text)]">{r.totalStudents}</p>
                          <p className="text-[10px] text-[var(--muted)]">Total</p>
                        </div>
                        <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-2">
                          <p className="font-mono text-base font-bold text-emerald-300">{r.passReady}</p>
                          <p className="text-[10px] text-[var(--muted)]">Pass Ready</p>
                        </div>
                        <div className="rounded-lg border border-rose-500/20 bg-rose-500/5 p-2">
                          <p className="font-mono text-base font-bold text-rose-300">{r.disqualified}</p>
                          <p className="text-[10px] text-[var(--muted)]">Disqualified</p>
                        </div>
                      </div>
                      <div className="mt-3">
                        <div className="flex justify-between text-[10px] text-[var(--muted)]">
                          <span>Pass readiness</span>
                          <span className="font-mono">{passPct}%</span>
                        </div>
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                          <div
                            className="h-full rounded-full bg-emerald-400 transition-all"
                            style={{ width: `${passPct}%` }}
                          />
                        </div>
                      </div>
                    </div>
                    <div className="mt-4 flex items-center gap-2 border-t border-[var(--border-subtle)] pt-3">
                      <Link
                        href={`/classroom?round=${encodeURIComponent(r.round)}`}
                        className="btn-ghost h-8 flex-1 text-xs"
                      >
                        <Users className="h-3.5 w-3.5" /> Classroom
                      </Link>
                      <Link
                        href={`/grades?round=${encodeURIComponent(r.round)}`}
                        className="btn-ghost h-8 flex-1 text-xs"
                      >
                        <GraduationCap className="h-3.5 w-3.5" /> Grades
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Interview Slots Section */}
      {(tab === "overview" || tab === "interviews") && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-[var(--text)]">
              <CalendarClock className="h-4 w-4 text-sky-400" />
              Scheduled Interview Slots ({filteredSlots.length})
            </h2>
            <Link href="/interviews/schedule" className="text-xs font-semibold text-[var(--theme-accent)] hover:underline">
              Schedule Center →
            </Link>
          </div>

          {filteredSlots.length === 0 ? (
            <div className="glass-panel p-6 text-center text-xs text-[var(--muted)]">
              No interview slots scheduled yet.
            </div>
          ) : (
            <div className="glass-panel overflow-hidden">
              <div className="overflow-x-auto">
                <table className="table-shell text-left">
                  <thead className="border-b border-[var(--border-subtle)] bg-[var(--panel-solid)]/95 text-xs uppercase text-[var(--muted)]">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Course</th>
                      <th className="px-4 py-3 font-semibold">Round</th>
                      <th className="px-4 py-3 font-semibold">Window</th>
                      <th className="px-4 py-3 font-semibold">Capacity</th>
                      <th className="px-4 py-3 font-semibold text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredSlots.slice(0, tab === "overview" ? 6 : 50).map((slot) => {
                      const fillPct =
                        slot.capacity > 0 ? Math.min(100, Math.round((slot.bookedCount / slot.capacity) * 100)) : 0;
                      return (
                        <tr key={slot.id} className="row-glow border-b border-[var(--border-subtle)] last:border-0">
                          <td className="px-4 py-3 font-semibold text-[var(--text)]">{slot.course}</td>
                          <td className="px-4 py-3 text-xs text-[var(--muted)]">{slot.roundName}</td>
                          <td className="px-4 py-3 font-mono text-xs text-[var(--text)]">
                            {formatDateTime(slot.startDateTime)} → {formatDateTime(slot.endDateTime)}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <div className="h-1.5 w-20 overflow-hidden rounded-full bg-white/[0.08]">
                                <div className="h-full rounded-full bg-sky-400" style={{ width: `${fillPct}%` }} />
                              </div>
                              <span className="font-mono text-xs text-[var(--muted)]">
                                {slot.bookedCount}/{slot.capacity}
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <span
                              className={`inline-flex rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase ${
                                slot.status === "open"
                                  ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-300"
                                  : "border-white/10 bg-white/[0.05] text-zinc-400"
                              }`}
                            >
                              {slot.status}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Pending Tasks (Manual Exam Reviews + Active Assignments) */}
      {(tab === "overview" || tab === "tasks") && (
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="glass-panel p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-[var(--text)]">
                <AlertTriangle className="h-4 w-4 text-amber-400" />
                Exams Awaiting Review ({filteredExams.length})
              </h2>
              <Link href="/interviews/exam" className="text-xs font-semibold text-[var(--theme-accent)] hover:underline">
                Exam Kiosk →
              </Link>
            </div>
            {filteredExams.length === 0 ? (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-4 text-xs text-emerald-300">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                All submitted exams have been graded.
              </div>
            ) : (
              <div className="space-y-2">
                {filteredExams.slice(0, tab === "overview" ? 5 : 30).map((e) => (
                  <div
                    key={e.attemptId}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-white/[0.02] p-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[var(--text)]">{e.applicantName}</p>
                      <p className="truncate text-xs text-[var(--muted)]">
                        {e.course} · Auto score {e.score}/{e.maxScore}
                        {e.screenChanges > 0 ? ` · ${e.screenChanges} tab switch(es)` : ""}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] text-[var(--muted)]">
                      {formatDateTime(e.submittedAt)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="glass-panel p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-[var(--text)]">
                <Filter className="h-4 w-4 text-violet-400" />
                Active Interview Assignments ({filteredAssignments.length})
              </h2>
              <Link href="/interviews" className="text-xs font-semibold text-[var(--theme-accent)] hover:underline">
                Manage →
              </Link>
            </div>
            {filteredAssignments.length === 0 ? (
              <p className="rounded-xl border border-[var(--border-subtle)] p-4 text-xs text-[var(--muted)]">
                No active interview assignments configured.
              </p>
            ) : (
              <div className="space-y-2">
                {filteredAssignments.slice(0, tab === "overview" ? 5 : 30).map((a) => (
                  <div
                    key={a.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-white/[0.02] p-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[var(--text)]">{a.course || "All Courses"}</p>
                      <p className="truncate text-xs text-[var(--muted)]">
                        {a.instructors.length} instructor(s) · {a.university || "All Universities"}
                      </p>
                    </div>
                    <Link
                      href="/interviews"
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] text-[var(--muted)] hover:border-itiAccent/40 hover:text-[var(--text)]"
                      aria-label="Open interviews"
                    >
                      <ArrowUpRight className="h-4 w-4" />
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Live Activity Feed */}
      {(tab === "overview" || tab === "activity") && (
        <section className="glass-panel p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-[var(--text)]">
              <Sparkles className="h-4 w-4 text-emerald-400" />
              Live Activity Feed ({filteredActivities.length})
            </h2>
          </div>

          {filteredActivities.length === 0 ? (
            <p className="py-6 text-center text-xs text-[var(--muted)]">No recent activity logged.</p>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)]">
              {filteredActivities.slice(0, tab === "overview" ? 8 : 50).map((item, idx) => (
                <div key={`${item.at}-${idx}`} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-2">
                    {actionBadge(item.action)}
                    {item.round && (
                      <span className="rounded-md border border-[var(--border-subtle)] bg-white/[0.03] px-2 py-0.5 font-mono text-[11px] text-[var(--text)]">
                        {item.round}
                      </span>
                    )}
                    <span className="text-xs text-[var(--text)]">{item.detail || "Action recorded"}</span>
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-[var(--muted)]">
                    <span className="truncate max-w-[180px]">{item.actor}</span>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1 font-mono">
                      <Clock className="h-3 w-3" />
                      {formatDateTime(item.at)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
