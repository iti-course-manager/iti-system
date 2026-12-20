"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  Activity,
  ArrowLeft,
  Award,
  BookOpen,
  CalendarCheck,
  CheckCircle2,
  ClipboardCheck,
  Download,
  ExternalLink,
  GraduationCap,
  Mail,
  MapPin,
  Phone,
  Printer,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { UserAvatar } from "@/components/ui/user-avatar";
import { EntityReportMenu } from "@/components/ui/entity-report-menu";
import type { EntityReportSpec } from "@/lib/entityReportPdf";
import type { StudentCareer } from "@/lib/studentCareer";
import type { Certificate } from "@/lib/certificates";
import {
  formatExamStatusLabel,
  type StaffActivitySummary,
  StaffAssignmentSummary,
  StaffRoundSummary,
  StudentExamSummary,
} from "@/lib/userStudentMatch";

type StaffProfileView = {
  email: string;
  name: string;
  role: string;
  avatarUrl: string | null;
  phone: string;
  nationalId: string;
  personal: {
    birthdate: string;
    gender: string;
    governorate: string;
  } | null;
  assignedRounds: StaffRoundSummary[];
  assignments: StaffAssignmentSummary[];
  activity: StaffActivitySummary[];
};

type UserTab =
  | "overview"
  | "staff"
  | "rounds"
  | "applications"
  | "exams"
  | "certificates";

function StatusBadge({ status }: { status: string }) {
  const s = (status || "").toLowerCase();
  const cls =
    s === "pass" || s === "approved" || s === "issued" || s === "passed" || s === "finalized"
      ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-300"
      : s === "disqualified" || s === "reject" || s === "rejected" || s === "fail" || s === "revoked"
        ? "border-rose-500/30 bg-rose-500/15 text-rose-300"
        : s === "waitlist" || s === "pending review" || s === "submitted" || s === "active"
          ? "border-amber-500/30 bg-amber-500/15 text-amber-300"
          : "border-white/10 bg-white/[0.05] text-[var(--muted)]";
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${cls}`}>
      {status || "—"}
    </span>
  );
}

function formatSafeDate(raw: string, includeTime = false): string {
  if (!raw) return "—";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  const iso = d.toISOString();
  return includeTime ? `${iso.slice(0, 10)} ${iso.slice(11, 16)}` : iso.slice(0, 10);
}

export function UserProfileClient({
  staff,
  studentCareer,
  studentExams,
}: {
  staff: StaffProfileView;
  studentCareer: StudentCareer | null;
  studentExams: StudentExamSummary[];
}) {
  const [tab, setTab] = useState<UserTab>("overview");
  const [downloadingCertId, setDownloadingCertId] = useState<string | null>(null);
  const [certError, setCertError] = useState<string | null>(null);

  const hasStudent = studentCareer !== null;
  const latestApp = studentCareer?.applications[0] ?? null;

  const attendanceSummary = useMemo(() => {
    if (!studentCareer) return { present: 0, total: 0, pct: 0 };
    const present = studentCareer.enrollments.reduce((s, e) => s + e.presentDays, 0);
    const total = studentCareer.enrollments.reduce((s, e) => s + e.totalDays, 0);
    return {
      present,
      total,
      pct: total > 0 ? Math.round((present / total) * 100) : 0,
    };
  }, [studentCareer]);

  const studentProfileHref = useMemo(() => {
    if (!studentCareer) return null;
    const key = studentCareer.nationalId || studentCareer.phone;
    return key ? `/students/${encodeURIComponent(key)}` : null;
  }, [studentCareer]);

  const tabs = useMemo(() => {
    const base: { id: UserTab; label: string; count?: number }[] = [
      { id: "overview", label: "Overview" },
      {
        id: "staff",
        label: "Staff Scope & Activity",
        count: staff.assignedRounds.length + staff.assignments.length,
      },
    ];
    if (studentCareer) {
      base.push(
        { id: "rounds", label: "Student Rounds", count: studentCareer.enrollments.length },
        { id: "applications", label: "Applications", count: studentCareer.applications.length },
        { id: "exams", label: "Exams", count: studentExams.length },
        { id: "certificates", label: "Certificates", count: studentCareer.certificates.length },
      );
    }
    return base;
  }, [staff.assignedRounds.length, staff.assignments.length, studentCareer, studentExams.length]);

  const handleDownloadCertificate = async (cert: Certificate) => {
    setCertError(null);
    setDownloadingCertId(cert.certificateId);
    try {
      const { buildCertificatePdf } = await import("@/lib/certificatePdf");
      const doc = buildCertificatePdf(cert);
      doc.save(`ITI-Certificate-${cert.certificateId}.pdf`);
    } catch (err) {
      setCertError(err instanceof Error ? err.message : "Failed to build certificate PDF.");
    } finally {
      setDownloadingCertId(null);
    }
  };

  const buildUnifiedUserReport = (): EntityReportSpec => {
    const tables: EntityReportSpec["tables"] = [
      {
        title: `Staff Assigned Classroom Rounds (${staff.assignedRounds.length})`,
        headers: ["Round", "Status"],
        rows: staff.assignedRounds.map((r) => [r.round, r.finalized ? "Finalized" : "Active"]),
      },
      {
        title: `Staff Interview Assignments (${staff.assignments.length})`,
        headers: ["Course", "Start Date", "End Date", "University", "Faculty"],
        rows: staff.assignments.map((a) => [
          a.course || "All",
          a.startDate || "—",
          a.endDate || "—",
          a.university || "All",
          a.faculty || "All",
        ]),
      },
      {
        title: `Recent Staff Activity (${staff.activity.length})`,
        headers: ["Timestamp", "Action", "Round", "Detail"],
        rows: staff.activity.map((act) => [
          formatSafeDate(act.at, true),
          act.action,
          act.round || act.course || "—",
          act.detail || "—",
        ]),
      },
    ];

    if (studentCareer) {
      tables.push(
        {
          title: `Student Classroom Rounds (${studentCareer.enrollments.length})`,
          headers: ["Round", "Course", "Attend", "Project", "Quiz", "Bonus", "Total", "Status"],
          rows: studentCareer.enrollments.map((e) => [
            e.round,
            e.course || "—",
            `${e.presentDays}/${e.totalDays}`,
            e.projectGrade || "—",
            e.quizGrade || "—",
            e.bonusPoints || "0",
            e.total || "—",
            e.finalStatus || e.status || "—",
          ]),
        },
        {
          title: `Student Applications & Interviews (${studentCareer.applications.length})`,
          headers: ["Date", "Course", "Interview", "Round", "Final Status"],
          rows: studentCareer.applications.map((a) => [
            a.timestamp || "—",
            a.course || "—",
            a.interviewStatus || "Pending",
            a.round || "—",
            a.finalStatus || "—",
          ]),
        },
        {
          title: `Student Exam Attempts (${studentExams.length})`,
          headers: ["Course", "Score", "Pass Mark", "Result", "Submitted"],
          rows: studentExams.map((ex) => [
            ex.course,
            `${ex.score}/${ex.maxScore}`,
            String(ex.passMark),
            formatExamStatusLabel(ex),
            formatSafeDate(ex.submittedAt),
          ]),
        },
        {
          title: `Student Certificates (${studentCareer.certificates.length})`,
          headers: ["Certificate ID", "Course", "Round", "Status", "Issued At"],
          rows: studentCareer.certificates.map((c) => [
            c.certificateId,
            c.course,
            c.round,
            c.status,
            formatSafeDate(c.issuedAt),
          ]),
        },
      );
    }

    return {
      filename: `user-profile-${staff.name}`,
      category: hasStudent
        ? "Dual-Identity Profile Report (Staff + Student)"
        : "Staff / User Profile Report",
      title: staff.name,
      subtitle: `${staff.role.replace("_", " ").toUpperCase()} · ${staff.email}${hasStudent ? " · Dual Identity (Staff + Student)" : ""}`,
      metadata: [
        { label: "Email", value: staff.email },
        { label: "Role", value: staff.role.replace("_", " ") },
        { label: "Phone", value: staff.phone || studentCareer?.phone || "—" },
        { label: "National ID", value: staff.nationalId || studentCareer?.nationalId || "—" },
        ...(staff.personal?.governorate
          ? [{ label: "Governorate", value: staff.personal.governorate }]
          : []),
        ...(latestApp?.university ? [{ label: "University", value: latestApp.university }] : []),
        ...(latestApp?.faculty ? [{ label: "Faculty", value: latestApp.faculty }] : []),
      ],
      kpis: [
        { label: "Assigned Rounds", value: String(staff.assignedRounds.length) },
        { label: "Interview Scopes", value: String(staff.assignments.length) },
        { label: "Staff Actions", value: String(staff.activity.length) },
        {
          label: hasStudent ? "Student Rounds" : "Role",
          value: hasStudent
            ? String(studentCareer?.summary.roundCount ?? 0)
            : staff.role.replace("_", " "),
        },
      ],
      tables,
    };
  };

  return (
    <div className="space-y-6">
      {/* Top Action Bar */}
      <div className="print:hidden flex flex-wrap items-center justify-between gap-2">
        <Link href="/admin/users" className="btn-ghost h-9 px-3 text-xs">
          <ArrowLeft className="h-3.5 w-3.5" /> User Management
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          {studentProfileHref && (
            <Link href={studentProfileHref} className="btn-ghost h-9 px-3.5 text-xs">
              <GraduationCap className="h-3.5 w-3.5" /> Open Student 360°
            </Link>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="btn-ghost h-9 px-3.5 text-xs"
          >
            <Printer className="h-3.5 w-3.5" /> Print
          </button>
          <EntityReportMenu label="Full Profile Report" buildSpec={buildUnifiedUserReport} />
        </div>
      </div>

      {/* Hero Identity Card */}
      <div className="glass-panel hud-brackets mesh-crimson p-5 sm:p-6">
        <div className="relative z-[2] flex items-start gap-4">
          <UserAvatar
            src={staff.avatarUrl}
            name={staff.name}
            email={staff.email}
            size="lg"
            className="shrink-0 shadow-[0_0_28px_-6px_color-mix(in_srgb,var(--theme-accent)_75%,transparent)]"
          />
          <div className="min-w-0 flex-1">
            <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-[var(--telemetry)]">
              OPERATOR RECORD // {hasStudent ? "DUAL IDENTITY (STAFF + STUDENT)" : "SYSTEM USER PROFILE"}
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <h2 className="text-2xl font-bold tracking-tight text-[var(--text)]">
                {staff.name}
              </h2>
              <span className="inline-flex items-center gap-1 rounded-full border border-violet-500/35 bg-violet-500/15 px-2.5 py-0.5 text-[11px] font-semibold capitalize text-violet-300">
                <ShieldCheck className="h-3 w-3" />
                {staff.role.replace("_", " ")}
              </span>
              {hasStudent && (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                  <GraduationCap className="h-3 w-3" />
                  Also an ITI Student
                </span>
              )}
            </div>

            {latestApp?.university && (
              <p className="mt-1 text-xs text-[var(--muted)] sm:text-sm">
                {[latestApp.university, latestApp.faculty].filter(Boolean).join(" · ")}
              </p>
            )}

            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-[var(--muted)]">
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-white/[0.04] px-2.5 py-1 font-mono text-[var(--text)]">
                <Mail className="h-3 w-3 text-[var(--theme-accent)]" /> {staff.email}
              </span>
              {(staff.phone || studentCareer?.phone) && (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-white/[0.04] px-2.5 py-1 font-mono text-[var(--text)]">
                  <Phone className="h-3 w-3 text-[var(--theme-accent)]" /> {staff.phone || studentCareer?.phone}
                </span>
              )}
              {(staff.nationalId || studentCareer?.nationalId) && (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-white/[0.04] px-2.5 py-1 font-mono text-[var(--text)]">
                  <UserRound className="h-3 w-3 text-[var(--telemetry)]" /> ID {staff.nationalId || studentCareer?.nationalId}
                </span>
              )}
              {staff.personal?.governorate && (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-white/[0.04] px-2.5 py-1 text-[var(--text)]">
                  <MapPin className="h-3 w-3 text-sky-400" /> {staff.personal.governorate} · {staff.personal.gender}
                </span>
              )}
              {staff.personal?.birthdate && (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-white/[0.04] px-2.5 py-1 text-[var(--text)]">
                  Born {staff.personal.birthdate}
                </span>
              )}
            </div>
          </div>
        </div>

        <div
          className={`relative z-[2] mt-5 grid grid-cols-2 gap-2.5 border-t border-[var(--border-subtle)] pt-4 ${
            hasStudent ? "sm:grid-cols-3 lg:grid-cols-5" : "sm:grid-cols-3"
          }`}
        >
          <div className="min-w-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--panel-solid)]/80 px-3 py-2.5 text-center">
            <p className="font-mono text-lg font-bold text-[var(--telemetry)]">{staff.assignedRounds.length}</p>
            <p className="truncate text-[10px] uppercase tracking-wider text-[var(--muted)]">Staff Rounds</p>
          </div>
          <div className="min-w-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--panel-solid)]/80 px-3 py-2.5 text-center">
            <p className="font-mono text-lg font-bold text-[var(--text)]">{staff.assignments.length}</p>
            <p className="truncate text-[10px] uppercase tracking-wider text-[var(--muted)]">Interview Scopes</p>
          </div>
          <div className="min-w-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--panel-solid)]/80 px-3 py-2.5 text-center">
            <p className="font-mono text-lg font-bold text-[var(--theme-accent)]">{staff.activity.length}</p>
            <p className="truncate text-[10px] uppercase tracking-wider text-[var(--muted)]">Staff Actions</p>
          </div>
          {hasStudent && (
            <>
              <div className="min-w-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--panel-solid)]/80 px-3 py-2.5 text-center">
                <p className="font-mono text-lg font-bold text-[var(--text)]">{studentCareer.summary.applicationCount}</p>
                <p className="truncate text-[10px] uppercase tracking-wider text-[var(--muted)]">Applications</p>
              </div>
              <div className="min-w-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--panel-solid)]/80 px-3 py-2.5 text-center">
                <p className="font-mono text-lg font-bold text-emerald-300">{studentCareer.summary.roundCount}</p>
                <p className="truncate text-[10px] uppercase tracking-wider text-[var(--muted)]">
                  Enrollments{studentCareer.summary.certificateCount > 0 ? ` · ${studentCareer.summary.certificateCount} certs` : ""}
                </p>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Dynamic Tabs */}
      <div
        role="tablist"
        aria-label="User profile sections"
        className="print:hidden isolate inline-flex flex-wrap gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--panel)] p-1"
      >
        {tabs.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(t.id)}
              className={`relative inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                active ? "text-[var(--theme-accent)]" : "text-[var(--muted)] hover:text-[var(--text)]"
              }`}
            >
              {active && (
                <motion.span
                  layoutId="user-profile-tab-pill"
                  transition={{ type: "spring", stiffness: 420, damping: 32 }}
                  className="absolute inset-0 -z-10 rounded-lg bg-itiAccent/15 ring-1 ring-inset ring-itiAccent/30"
                />
              )}
              <span>{t.label}</span>
              {typeof t.count === "number" && (
                <span className="rounded-full bg-white/[0.08] px-1.5 py-0.5 font-mono text-[10px]">
                  {t.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {certError && (
        <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs font-medium text-rose-300">
          {certError}
        </div>
      )}

      {/* Compact Staff Overview Row */}
      {tab === "overview" && (
        <section className="grid gap-4 lg:grid-cols-3">
          <div className="glass-panel hud-ring mesh-ghost p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--text)]">
                <ShieldCheck className="h-3.5 w-3.5 text-[var(--telemetry)]" />
                Assigned Rounds
              </h3>
              <span className="font-mono text-xs font-bold text-[var(--telemetry)]">{staff.assignedRounds.length}</span>
            </div>
            {staff.assignedRounds.length === 0 ? (
              <p className="mt-2 text-xs text-[var(--muted)]">None assigned.</p>
            ) : (
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {staff.assignedRounds.map((r) => (
                  <Link
                    key={r.round}
                    href={
                      r.finalized
                        ? `/grades?round=${encodeURIComponent(r.round)}`
                        : `/classroom?round=${encodeURIComponent(r.round)}`
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-white/[0.03] px-2.5 py-1 text-[11px] font-medium text-[var(--text)] hover:border-[var(--theme-accent)]/40"
                  >
                    <span className="truncate">{r.round}</span>
                    <StatusBadge status={r.finalized ? "Finalized" : "Active"} />
                  </Link>
                ))}
              </div>
            )}
          </div>

          <div className="glass-panel hud-ring mesh-ghost p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--text)]">
                <CalendarCheck className="h-3.5 w-3.5 text-[var(--telemetry)]" />
                Interview Scopes
              </h3>
              <span className="font-mono text-xs font-bold text-[var(--text)]">{staff.assignments.length}</span>
            </div>
            {staff.assignments.length === 0 ? (
              <p className="mt-2 text-xs text-[var(--muted)]">None configured.</p>
            ) : (
              <ul className="mt-2 space-y-1.5 text-xs">
                {staff.assignments.slice(0, 3).map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-2 text-[var(--muted)]">
                    <span className="truncate font-medium text-[var(--text)]">{a.course || "All courses"}</span>
                    <span className="shrink-0 font-mono text-[11px]">{a.startDate || "—"}</span>
                  </li>
                ))}
                {staff.assignments.length > 3 && (
                  <li>
                    <button
                      type="button"
                      onClick={() => setTab("staff")}
                      className="text-[11px] font-semibold text-[var(--telemetry)] hover:underline"
                    >
                      View all {staff.assignments.length} scopes →
                    </button>
                  </li>
                )}
              </ul>
            )}
          </div>

          <div className="glass-panel hud-ring mesh-ghost p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--text)]">
                <Activity className="h-3.5 w-3.5 text-[var(--theme-accent)]" />
                Recent Staff Activity
              </h3>
              <span className="font-mono text-xs font-bold text-[var(--theme-accent)]">{staff.activity.length}</span>
            </div>
            {staff.activity.length === 0 ? (
              <p className="mt-2 text-xs text-[var(--muted)]">No audit log entries recorded.</p>
            ) : (
              <ul className="mt-2 space-y-1.5 text-xs">
                {staff.activity.slice(0, 3).map((act, idx) => (
                  <li key={`${act.at}-${idx}`} className="flex items-center justify-between gap-2 text-[var(--muted)]">
                    <span className="truncate font-medium text-[var(--text)]">
                      {act.action} · {act.round || act.course || "—"}
                    </span>
                    <span className="shrink-0 font-mono text-[11px]">{formatSafeDate(act.at)}</span>
                  </li>
                ))}
                {staff.activity.length > 3 && (
                  <li>
                    <button
                      type="button"
                      onClick={() => setTab("staff")}
                      className="text-[11px] font-semibold text-[var(--telemetry)] hover:underline"
                    >
                      View all {staff.activity.length} actions →
                    </button>
                  </li>
                )}
              </ul>
            )}
          </div>
        </section>
      )}

      {/* Full Staff Scope & Activity (dedicated tab) */}
      {tab === "staff" && (
        <section className="space-y-4">
          <div className="glass-panel hud-ring mesh-ghost overflow-hidden p-5">
            <h3 className="flex items-center gap-2 text-sm font-bold text-[var(--text)]">
              <ShieldCheck className="h-4 w-4 text-[var(--telemetry)]" />
              Assigned Classroom Rounds ({staff.assignedRounds.length})
            </h3>
            {staff.assignedRounds.length === 0 ? (
              <p className="mt-2 text-xs text-[var(--muted)]">No classroom rounds currently assigned.</p>
            ) : (
              <div className="mt-3 flex flex-wrap gap-2">
                {staff.assignedRounds.map((r) => (
                  <Link
                    key={r.round}
                    href={
                      r.finalized
                        ? `/grades?round=${encodeURIComponent(r.round)}`
                        : `/classroom?round=${encodeURIComponent(r.round)}`
                    }
                    className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-white/[0.03] px-3 py-1.5 text-xs font-medium text-[var(--text)] transition-colors hover:border-[var(--theme-accent)]/40"
                  >
                    <span>{r.round}</span>
                    <StatusBadge status={r.finalized ? "Finalized" : "Active"} />
                    <ExternalLink className="h-3 w-3 opacity-60" />
                  </Link>
                ))}
              </div>
            )}
          </div>

          <div className="glass-panel hud-ring mesh-ghost overflow-hidden">
            <div className="border-b border-[var(--border-subtle)] px-5 py-3">
              <h3 className="flex items-center gap-2 text-sm font-bold text-[var(--text)]">
                <CalendarCheck className="h-4 w-4 text-[var(--telemetry)]" />
                Interview Assignment Scopes ({staff.assignments.length})
              </h3>
            </div>
            {staff.assignments.length === 0 ? (
              <p className="p-5 text-xs text-[var(--muted)]">No interview assignment scopes configured.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="table-shell text-left">
                  <thead className="border-b border-[var(--border-subtle)] bg-white/[0.03] text-[11px] uppercase text-[var(--muted)]">
                    <tr>
                      <th className="px-4 py-2.5">Course</th>
                      <th className="px-4 py-2.5">Dates</th>
                      <th className="px-4 py-2.5">University</th>
                      <th className="px-4 py-2.5">Faculty</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)] text-xs">
                    {staff.assignments.map((a) => (
                      <tr key={a.id} className="hover:bg-white/[0.02]">
                        <td className="px-4 py-2.5 font-semibold text-[var(--text)]">{a.course || "All"}</td>
                        <td className="px-4 py-2.5 font-mono text-[var(--muted)]">
                          {a.startDate || "—"} – {a.endDate || "—"}
                        </td>
                        <td className="px-4 py-2.5 text-[var(--muted)]">{a.university || "All"}</td>
                        <td className="px-4 py-2.5 text-[var(--muted)]">{a.faculty || "All"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="glass-panel hud-ring mesh-ghost overflow-hidden">
            <div className="border-b border-[var(--border-subtle)] px-5 py-3">
              <h3 className="flex items-center gap-2 text-sm font-bold text-[var(--text)]">
                <Activity className="h-4 w-4 text-[var(--theme-accent)]" />
                Recent Staff Activity ({staff.activity.length})
              </h3>
            </div>
            {staff.activity.length === 0 ? (
              <p className="p-5 text-xs text-[var(--muted)]">No recent audit log entries recorded for this account.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="table-shell text-left">
                  <thead className="border-b border-[var(--border-subtle)] bg-white/[0.03] text-[11px] uppercase text-[var(--muted)]">
                    <tr>
                      <th className="px-4 py-2.5">Timestamp</th>
                      <th className="px-4 py-2.5">Action</th>
                      <th className="px-4 py-2.5">Round / Track</th>
                      <th className="px-4 py-2.5">Detail</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)] text-xs">
                    {staff.activity.slice(0, 50).map((act, idx) => (
                      <tr key={`${act.at}-${idx}`} className="hover:bg-white/[0.02]">
                        <td className="px-4 py-2.5 font-mono text-[var(--muted)]">
                          {formatSafeDate(act.at, true)}
                        </td>
                        <td className="px-4 py-2.5">
                          <StatusBadge status={act.action} />
                        </td>
                        <td className="px-4 py-2.5 font-semibold text-[var(--text)]">
                          {act.round || act.course || "—"}
                        </td>
                        <td className="px-4 py-2.5 text-[var(--muted)]">{act.detail || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Student Career Sections (Dual-Identity) */}
      {studentCareer && ((tab === "overview" && studentCareer.enrollments.length > 0) || tab === "rounds") && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-bold text-[var(--text)]">
              <GraduationCap className="h-4 w-4 text-emerald-300" />
              Student Classroom Rounds &amp; Grades ({studentCareer.enrollments.length})
            </h3>
            <span className="text-xs text-[var(--muted)]">
              Attendance {attendanceSummary.present}/{attendanceSummary.total} ({attendanceSummary.pct}%)
            </span>
          </div>
          {studentCareer.enrollments.length === 0 ? (
            <div className="glass-panel p-5 text-xs text-[var(--muted)]">
              No classroom enrollments recorded as a student.
            </div>
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              {studentCareer.enrollments.map((enr) => {
                const status = enr.finalStatus || enr.status;
                return (
                  <div key={enr.round} className="glass-panel hud-ring noise-overlay mesh-ghost p-5 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[var(--telemetry)]">
                          {enr.course || "Course"} · {enr.finalized ? "Finalized" : "Active"}
                        </p>
                        <h4 className="mt-1 text-base font-bold text-[var(--text)]">{enr.round}</h4>
                      </div>
                      <StatusBadge status={status} />
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-5">
                      <div className="rounded-lg border border-[var(--border-subtle)] bg-white/[0.02] p-2">
                        <p className="text-[10px] uppercase text-[var(--muted)]">Attend</p>
                        <p className="mt-0.5 font-mono text-xs font-bold text-[var(--text)]">
                          {enr.presentDays}/{enr.totalDays}
                        </p>
                      </div>
                      <div className="rounded-lg border border-[var(--border-subtle)] bg-white/[0.02] p-2">
                        <p className="text-[10px] uppercase text-[var(--muted)]">Project</p>
                        <p className="mt-0.5 font-mono text-xs font-bold text-[var(--text)]">
                          {enr.projectGrade || "—"}
                        </p>
                      </div>
                      <div className="rounded-lg border border-[var(--border-subtle)] bg-white/[0.02] p-2">
                        <p className="text-[10px] uppercase text-[var(--muted)]">Quiz</p>
                        <p className="mt-0.5 font-mono text-xs font-bold text-[var(--text)]">
                          {enr.quizGrade || "—"}
                        </p>
                      </div>
                      <div className="rounded-lg border border-[var(--border-subtle)] bg-white/[0.02] p-2">
                        <p className="text-[10px] uppercase text-[var(--muted)]">Bonus</p>
                        <p className="mt-0.5 font-mono text-xs font-bold text-[var(--text)]">
                          {enr.bonusPoints || "0"}
                        </p>
                      </div>
                      <div className="rounded-lg border border-[var(--border-subtle)] bg-white/[0.02] p-2">
                        <p className="text-[10px] uppercase text-[var(--muted)]">Total</p>
                        <p className="mt-0.5 font-mono text-xs font-bold text-[var(--theme-accent)]">
                          {enr.total || "—"}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {studentCareer && ((tab === "overview" && studentCareer.applications.length > 0) || tab === "applications") && (
        <section className="space-y-3">
          <h3 className="flex items-center gap-2 text-sm font-bold text-[var(--text)]">
            <BookOpen className="h-4 w-4 text-[var(--telemetry)]" />
            Student Applications &amp; Interviews ({studentCareer.applications.length})
          </h3>
          {studentCareer.applications.length === 0 ? (
            <div className="glass-panel p-5 text-xs text-[var(--muted)]">No student applications recorded.</div>
          ) : (
            <div className="glass-panel hud-ring mesh-ghost overflow-hidden">
              <div className="overflow-x-auto">
                <table className="table-shell text-left">
                  <thead className="border-b border-[var(--border-subtle)] bg-white/[0.03] text-[11px] uppercase text-[var(--muted)]">
                    <tr>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3">Course</th>
                      <th className="px-4 py-3">University · Faculty</th>
                      <th className="px-4 py-3">Interview</th>
                      <th className="px-4 py-3">Round</th>
                      <th className="px-4 py-3">Final</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)] text-xs">
                    {studentCareer.applications.map((a, idx) => (
                      <tr key={`${a.course}-${a.timestamp}-${idx}`} className="hover:bg-white/[0.02]">
                        <td className="px-4 py-3 font-mono text-[var(--muted)]">{a.timestamp || "—"}</td>
                        <td className="px-4 py-3 font-semibold text-[var(--text)]">{a.course || "—"}</td>
                        <td className="px-4 py-3 text-[var(--muted)]">
                          {[a.university, a.faculty].filter(Boolean).join(" · ") || "—"}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge status={a.interviewStatus || "Pending"} />
                        </td>
                        <td className="px-4 py-3 text-[var(--muted)]">{a.round || "—"}</td>
                        <td className="px-4 py-3">
                          {a.finalStatus ? <StatusBadge status={a.finalStatus} /> : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      )}

      {studentCareer && ((tab === "overview" && studentExams.length > 0) || tab === "exams") && (
        <section className="space-y-3">
          <h3 className="flex items-center gap-2 text-sm font-bold text-[var(--text)]">
            <ClipboardCheck className="h-4 w-4 text-[var(--telemetry)]" />
            Student Exam Attempts ({studentExams.length})
          </h3>
          {studentExams.length === 0 ? (
            <div className="glass-panel p-5 text-xs text-[var(--muted)]">No exam attempts found.</div>
          ) : (
            <div className="glass-panel hud-ring mesh-ghost overflow-hidden">
              <div className="overflow-x-auto">
                <table className="table-shell text-left">
                  <thead className="border-b border-[var(--border-subtle)] bg-white/[0.03] text-[11px] uppercase text-[var(--muted)]">
                    <tr>
                      <th className="px-4 py-3">Course</th>
                      <th className="px-4 py-3 text-right">Score</th>
                      <th className="px-4 py-3 text-right">Pass Mark</th>
                      <th className="px-4 py-3">Result</th>
                      <th className="px-4 py-3">Submitted</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)] text-xs">
                    {studentExams.map((ex) => {
                      return (
                        <tr key={ex.attemptId} className="hover:bg-white/[0.02]">
                          <td className="px-4 py-3 font-semibold text-[var(--text)]">{ex.course}</td>
                          <td className="px-4 py-3 text-right font-mono font-semibold text-[var(--text)]">
                            {ex.score} / {ex.maxScore}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-[var(--muted)]">{ex.passMark}</td>
                          <td className="px-4 py-3">
                            <StatusBadge status={formatExamStatusLabel(ex)} />
                          </td>
                          <td className="px-4 py-3 font-mono text-[var(--muted)]">
                            {formatSafeDate(ex.submittedAt)}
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

      {studentCareer && ((tab === "overview" && studentCareer.certificates.length > 0) || tab === "certificates") && (
        <section className="space-y-3">
          <h3 className="flex items-center gap-2 text-sm font-bold text-[var(--text)]">
            <Award className="h-4 w-4 text-amber-300" />
            Student Certificates ({studentCareer.certificates.length})
          </h3>
          {studentCareer.certificates.length === 0 ? (
            <div className="glass-panel p-5 text-xs text-[var(--muted)]">No certificates issued as a student.</div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {studentCareer.certificates.map((c) => (
                <div key={c.certificateId} className="glass-panel hud-ring noise-overlay mesh-ghost flex items-center justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                      <p className="truncate text-sm font-bold text-[var(--text)]">{c.course}</p>
                      <StatusBadge status={c.status} />
                    </div>
                    <p className="mt-1 font-mono text-[11px] text-[var(--muted)]">
                      {c.round} · {c.certificateId}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDownloadCertificate(c)}
                    disabled={downloadingCertId === c.certificateId}
                    className="btn-ghost h-8 shrink-0 px-3 text-xs disabled:opacity-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {downloadingCertId === c.certificateId ? "PDF…" : "PDF"}
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
