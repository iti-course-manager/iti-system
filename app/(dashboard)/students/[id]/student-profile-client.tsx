"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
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
  Plus,
  Printer,
  ShieldAlert,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import type { StudentCareerResult } from "@/app/(dashboard)/student/actions";
import {
  issueCertificateAction,
  revokeCertificateAction,
} from "@/app/(dashboard)/student/certificateActions";
import type { Certificate } from "@/lib/certificates";
import { EntityReportMenu } from "@/components/ui/entity-report-menu";
import type { EntityReportSpec } from "@/lib/entityReportPdf";
import type { UserRole } from "@/lib/types";
import {
  formatExamStatusLabel,
  type LinkedStaffProfile,
  type StudentExamSummary,
} from "@/lib/userStudentMatch";

export type { StudentExamSummary } from "@/lib/userStudentMatch";

type ProfileTab = "overview" | "rounds" | "applications" | "exams" | "certificates" | "staff";

function StatusBadge({ status }: { status: string }) {
  const s = (status || "").toLowerCase();
  const cls =
    s === "pass" || s === "approved" || s === "issued" || s === "passed"
      ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-300"
      : s === "disqualified" || s === "reject" || s === "rejected" || s === "fail" || s === "revoked"
        ? "border-rose-500/30 bg-rose-500/15 text-rose-300"
        : s === "waitlist" || s === "pending review" || s === "submitted"
          ? "border-amber-500/30 bg-amber-500/15 text-amber-300"
          : "border-white/10 bg-white/[0.05] text-[var(--muted)]";
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${cls}`}>
      {status || "—"}
    </span>
  );
}

function attendancePill(value: string): string {
  const v = value.trim().toLowerCase();
  if (v === "present" || v === "attended") return "border-emerald-500/30 bg-emerald-500/15 text-emerald-300";
  if (v === "absent" || v === "not present") return "border-rose-500/30 bg-rose-500/15 text-rose-300";
  if (v === "excused") return "border-amber-500/30 bg-amber-500/15 text-amber-300";
  return "border-[var(--border-subtle)] bg-white/[0.03] text-[var(--muted)]";
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "ST";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formatSafeDate(raw: string, includeTime = false): string {
  if (!raw) return "—";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  const iso = d.toISOString();
  return includeTime ? `${iso.slice(0, 10)} ${iso.slice(11, 16)}` : iso.slice(0, 10);
}

export function StudentProfileClient({
  role,
  lookupId,
  initialResult,
  exams,
  linkedStaff = null,
}: {
  role: UserRole;
  lookupId: string;
  initialResult: StudentCareerResult;
  exams: StudentExamSummary[];
  linkedStaff?: LinkedStaffProfile | null;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<ProfileTab>("overview");
  const [certBusy, setCertBusy] = useState<string | null>(null);
  const [certMsg, setCertMsg] = useState<{ text: string; type: "success" | "error" } | null>(null);

  const isAdmin = role === "admin" || role === "system_admin";
  const backHref = isAdmin ? "/students/monitor" : "/classroom";
  const backLabel = isAdmin ? "Back to Student Directory" : "Back to Classrooms";

  const attendanceSummary = useMemo(() => {
    const list = initialResult.success && initialResult.found ? initialResult.career.enrollments : [];
    const present = list.reduce((acc, e) => acc + e.presentDays, 0);
    const total = list.reduce((acc, e) => acc + e.totalDays, 0);
    const pct = total > 0 ? Math.round((present / total) * 100) : 0;
    return { present, total, pct };
  }, [initialResult]);

  if (!initialResult.success || !initialResult.found) {
    return (
      <div className="space-y-4">
        <Link href={backHref} className="btn-ghost inline-flex h-9 px-3 text-xs">
          <ArrowLeft className="h-3.5 w-3.5" /> {backLabel}
        </Link>
        <div className="glass-panel p-8 text-center">
          <UserRound className="mx-auto h-10 w-10 text-[var(--muted)]" />
          <h2 className="mt-3 text-lg font-bold text-[var(--text)]">Student Not Found</h2>
          <p className="mt-1 text-xs text-[var(--muted)]">
            {initialResult.success
              ? `No records matching "${lookupId}" were found within your access scope.`
              : initialResult.error}
          </p>
        </div>
      </div>
    );
  }

  const { career, canIssueCertificates } = initialResult;
  const latestApp = career.applications[0];

  const staffFullVisible = Boolean(linkedStaff?.fullDetailsVisible);
  const tabs: { id: ProfileTab; label: string; count?: number }[] = [
    { id: "overview", label: "Overview" },
    { id: "rounds", label: "Rounds & Grades", count: career.enrollments.length },
    { id: "applications", label: "Applications", count: career.applications.length },
    { id: "exams", label: "Exams", count: exams.length },
    { id: "certificates", label: "Certificates", count: career.certificates.length },
    ...(staffFullVisible && linkedStaff
      ? [
          {
            id: "staff" as const,
            label: "Staff Profile",
            count: linkedStaff.assignedRounds.length + linkedStaff.interviewAssignments.length,
          },
        ]
      : []),
  ];

  const handleIssueCertificate = async (round: string) => {
    if (certBusy !== null) return;
    setCertMsg(null);
    setCertBusy(`issue:${round}`);
    try {
      const res = await issueCertificateAction({
        nationalId: career.nationalId,
        round,
      });
      if (res.success) {
        setCertMsg({ text: `Certificate issued for ${round}.`, type: "success" });
        router.refresh();
      } else {
        setCertMsg({ text: res.error || "Failed to issue certificate.", type: "error" });
      }
    } catch (err) {
      setCertMsg({
        text: err instanceof Error ? err.message : "Failed to issue certificate.",
        type: "error",
      });
    } finally {
      setCertBusy(null);
    }
  };

  const handleRevokeCertificate = async (certificateId: string) => {
    if (certBusy !== null) return;
    if (!window.confirm("Revoke this certificate?")) return;
    setCertMsg(null);
    setCertBusy(`revoke:${certificateId}`);
    try {
      const res = await revokeCertificateAction(certificateId);
      if (res.success) {
        setCertMsg({ text: "Certificate revoked.", type: "success" });
        router.refresh();
      } else {
        setCertMsg({ text: res.error || "Failed to revoke certificate.", type: "error" });
      }
    } catch (err) {
      setCertMsg({
        text: err instanceof Error ? err.message : "Failed to revoke certificate.",
        type: "error",
      });
    } finally {
      setCertBusy(null);
    }
  };

  const handleDownloadCertificate = async (cert: Certificate) => {
    setCertMsg(null);
    setCertBusy(`dl:${cert.certificateId}`);
    try {
      const { buildCertificatePdf } = await import("@/lib/certificatePdf");
      const doc = buildCertificatePdf(cert);
      doc.save(`ITI-Certificate-${cert.certificateId}.pdf`);
    } catch (err) {
      setCertMsg({
        text: err instanceof Error ? err.message : "Failed to build certificate PDF.",
        type: "error",
      });
    } finally {
      setCertBusy(null);
    }
  };

  const buildStudentReport = (): EntityReportSpec => {
    const tables: EntityReportSpec["tables"] = [
      {
        title: `Classroom Rounds (${career.enrollments.length})`,
        headers: ["Round", "Course", "Attend", "Project", "Quiz", "Bonus", "Total", "Status"],
        rows: career.enrollments.map((e) => [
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
        title: `Applications & Interviews (${career.applications.length})`,
        headers: ["Date", "Course", "Interview", "Round", "Final Status"],
        rows: career.applications.map((a) => [
          a.timestamp || "—",
          a.course || "—",
          a.interviewStatus || "Pending",
          a.round || "—",
          a.finalStatus || "—",
        ]),
      },
      {
        title: `Exam Attempts (${exams.length})`,
        headers: ["Course", "Score", "Pass Mark", "Result", "Submitted"],
        rows: exams.map((ex) => [
          ex.course,
          `${ex.score}/${ex.maxScore}`,
          String(ex.passMark),
          formatExamStatusLabel(ex),
          formatSafeDate(ex.submittedAt),
        ]),
      },
      {
        title: `Certificates (${career.certificates.length})`,
        headers: ["Certificate ID", "Course", "Round", "Status", "Issued At"],
        rows: career.certificates.map((c) => [
          c.certificateId,
          c.course,
          c.round,
          c.status,
          c.issuedAt || "—",
        ]),
      },
    ];

    if (staffFullVisible && linkedStaff) {
      tables.push(
        {
          title: `Staff Assigned Rounds (${linkedStaff.assignedRounds.length})`,
          headers: ["Round", "Status"],
          rows: linkedStaff.assignedRounds.map((r) => [
            r.round,
            r.finalized ? "Finalized" : "Active",
          ]),
        },
        {
          title: `Staff Interview Assignments (${linkedStaff.interviewAssignments.length})`,
          headers: ["Course", "Start Date", "End Date", "University", "Faculty"],
          rows: linkedStaff.interviewAssignments.map((a) => [
            a.course || "All",
            a.startDate || "—",
            a.endDate || "—",
            a.university || "All",
            a.faculty || "All",
          ]),
        },
        {
          title: `Recent Staff Activity (${linkedStaff.recentActivity.length})`,
          headers: ["Timestamp", "Action", "Round", "Detail"],
          rows: linkedStaff.recentActivity.map((act) => [
            formatSafeDate(act.at, true),
            act.action,
            act.round || act.course || "—",
            act.detail || "—",
          ]),
        },
      );
    }

    return {
      filename: `student-${career.displayName}`,
      category:
        staffFullVisible && linkedStaff
          ? "Dual-Identity Profile Report (Student + Staff)"
          : "Student 360 Profile Report",
      title: career.displayName,
      subtitle: [
        [latestApp?.university, latestApp?.faculty].filter(Boolean).join(" · ") || "ITI Student",
        linkedStaff ? `Also Staff (${linkedStaff.role.replace("_", " ")})` : "",
      ]
        .filter(Boolean)
        .join(" · "),
      metadata: [
        { label: "University", value: latestApp?.university || "—" },
        { label: "Faculty", value: latestApp?.faculty || "—" },
        ...(career.phone ? [{ label: "Phone", value: career.phone }] : []),
        ...(latestApp?.email ? [{ label: "Email", value: latestApp.email }] : []),
        ...(career.nationalId ? [{ label: "National ID", value: career.nationalId }] : []),
        ...(career.personal?.governorate ? [{ label: "Governorate", value: career.personal.governorate }] : []),
        ...(staffFullVisible && linkedStaff
          ? [
              { label: "Staff Role", value: linkedStaff.role.replace("_", " ") },
              { label: "Staff Email", value: linkedStaff.email },
            ]
          : []),
      ],
      kpis: [
        { label: "Applications", value: String(career.summary.applicationCount) },
        { label: "Rounds", value: String(career.summary.roundCount) },
        { label: "Attendance", value: `${attendanceSummary.pct}%` },
        { label: "Certificates", value: String(career.summary.certificateCount) },
      ],
      tables,
    };
  };

  return (
    <div className="space-y-6">
      {/* Top Action Bar */}
      <div className="print:hidden flex flex-wrap items-center justify-between gap-2">
        <Link href={backHref} className="btn-ghost h-9 px-3 text-xs">
          <ArrowLeft className="h-3.5 w-3.5" /> {backLabel}
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          {linkedStaff?.canOpenUserProfile && (
            <Link
              href={`/admin/users/${encodeURIComponent(linkedStaff.email)}`}
              className="btn-ghost h-9 px-3.5 text-xs"
            >
              <ShieldCheck className="h-3.5 w-3.5" /> Open User Profile
            </Link>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="btn-ghost h-9 px-3.5 text-xs"
          >
            <Printer className="h-3.5 w-3.5" /> Print
          </button>
          <EntityReportMenu label="Full Student Report" buildSpec={buildStudentReport} />
        </div>
      </div>

      {/* Hero Student Identity Card */}
      <div className="glass-panel mesh-crimson p-5 sm:p-6">
        <div className="flex items-start gap-4">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-itiAccent to-rose-900 font-mono text-xl font-bold text-white shadow-lg ring-2 ring-white/15">
            {initialsOf(career.displayName)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-2xl font-bold tracking-tight text-[var(--text)]">
                {career.displayName}
              </h2>
              {career.enrollments[0] && (
                <StatusBadge status={career.enrollments[0].finalStatus || career.enrollments[0].status} />
              )}
              {linkedStaff && (
                <span className="inline-flex items-center gap-1 rounded-full border border-violet-500/35 bg-violet-500/15 px-2.5 py-0.5 text-[11px] font-semibold capitalize text-violet-300">
                  <ShieldCheck className="h-3 w-3" />
                  Dual Identity · Staff ({linkedStaff.role.replace("_", " ")})
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-[var(--muted)] sm:text-sm">
              {[latestApp?.university, latestApp?.faculty].filter(Boolean).join(" · ") ||
                "ITI Program Student"}
            </p>

            {/* Contact & Personal Pills (Admin-only for contact/ID) */}
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-[var(--muted)]">
              {career.phone && (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-white/[0.04] px-2.5 py-1 font-mono text-[var(--text)]">
                  <Phone className="h-3 w-3 text-[var(--theme-accent)]" /> {career.phone}
                </span>
              )}
              {latestApp?.email && (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-white/[0.04] px-2.5 py-1 text-[var(--text)]">
                  <Mail className="h-3 w-3 text-[var(--theme-accent)]" /> {latestApp.email}
                </span>
              )}
              {career.nationalId && (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-white/[0.04] px-2.5 py-1 font-mono text-[var(--text)]">
                  ID: {career.nationalId}
                </span>
              )}
              {career.personal?.governorate && (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-white/[0.04] px-2.5 py-1 text-[var(--text)]">
                  <MapPin className="h-3 w-3 text-sky-400" /> {career.personal.governorate}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-2.5 border-t border-[var(--border-subtle)] pt-4 sm:grid-cols-4">
          <div className="min-w-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--panel-solid)]/80 px-3 py-2.5 text-center">
            <p className="font-mono text-lg font-bold text-[var(--text)]">{career.summary.applicationCount}</p>
            <p className="truncate text-[10px] uppercase tracking-wider text-[var(--muted)]">Applications</p>
          </div>
          <div className="min-w-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--panel-solid)]/80 px-3 py-2.5 text-center">
            <p className="font-mono text-lg font-bold text-[var(--text)]">{career.summary.roundCount}</p>
            <p className="truncate text-[10px] uppercase tracking-wider text-[var(--muted)]">Rounds</p>
          </div>
          <div className="min-w-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--panel-solid)]/80 px-3 py-2.5 text-center">
            <p className="font-mono text-lg font-bold text-emerald-300">{attendanceSummary.pct}%</p>
            <p className="truncate text-[10px] uppercase tracking-wider text-[var(--muted)]">Attendance</p>
          </div>
          <div className="min-w-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--panel-solid)]/80 px-3 py-2.5 text-center">
            <p className="font-mono text-lg font-bold text-amber-300">{career.summary.certificateCount}</p>
            <p className="truncate text-[10px] uppercase tracking-wider text-[var(--muted)]">Certificates</p>
          </div>
        </div>
      </div>

      {/* Dynamic Tabs */}
      <div
        role="tablist"
        aria-label="Student profile sections"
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
                  layoutId="student-profile-tab-pill"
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

      {certMsg && (
        <div
          role="alert"
          className={`rounded-xl border p-3 text-xs font-medium animate-pop ${
            certMsg.type === "success"
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
              : "border-rose-500/30 bg-rose-500/10 text-rose-300"
          }`}
        >
          {certMsg.text}
        </div>
      )}

      {/* Rounds & Grades Section */}
      {(tab === "overview" || tab === "rounds") && (
        <section className="space-y-3">
          <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-[var(--text)]">
            <CalendarCheck className="h-4 w-4 text-[var(--theme-accent)]" />
            Classroom Rounds &amp; Performance ({career.enrollments.length})
          </h2>

          {career.enrollments.length === 0 ? (
            <div className="glass-panel p-6 text-center text-xs text-[var(--muted)]">
              Not enrolled in any rounds yet.
            </div>
          ) : (
            <div className="space-y-3">
              {career.enrollments.map((enr) => {
                const attendanceEntries = Object.entries(enr.attendance || {});
                const taskEntries = Object.entries(enr.tasks || {});
                const hasCert = career.certificates.some(
                  (c) => c.round === enr.round && c.status === "issued",
                );
                return (
                  <div key={enr.round} className="glass-panel p-4 sm:p-5 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-bold text-[var(--text)]">{enr.round}</h3>
                          <StatusBadge status={enr.finalStatus || enr.status} />
                          {enr.finalized && (
                            <span className="rounded-full border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[10px] font-semibold text-sky-300">
                              Finalized
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-[var(--muted)]">
                          {enr.course || "Course"} · Attendance {enr.presentDays}/{enr.totalDays} days
                        </p>
                      </div>
                      <div className="print:hidden flex flex-wrap items-center gap-2">
                        {!enr.finalized && (
                          <Link
                            href={`/classroom?round=${encodeURIComponent(enr.round)}`}
                            className="btn-ghost h-8 px-3 text-xs"
                          >
                            Classroom <ExternalLink className="h-3 w-3" />
                          </Link>
                        )}
                        <Link
                          href={`/grades?round=${encodeURIComponent(enr.round)}`}
                          className="btn-ghost h-8 px-3 text-xs"
                        >
                          Grades <ExternalLink className="h-3 w-3" />
                        </Link>
                        {canIssueCertificates &&
                          enr.finalized &&
                          career.nationalId !== "" &&
                          !hasCert &&
                          (enr.status === "Pass" || enr.finalStatus === "Pass") && (
                          <button
                            type="button"
                            disabled={certBusy === `issue:${enr.round}`}
                            onClick={() => handleIssueCertificate(enr.round)}
                            className="btn-blood h-8 px-3 text-xs"
                          >
                            <Plus className="h-3 w-3" />
                            {certBusy === `issue:${enr.round}` ? "Issuing…" : "Issue Cert"}
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Grade Tiles */}
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      <div className="rounded-xl border border-[var(--border-subtle)] bg-white/[0.02] p-2.5">
                        <p className="text-[10px] uppercase tracking-wider text-[var(--muted)]">Project</p>
                        <p className="mt-0.5 font-mono text-base font-bold text-[var(--text)]">
                          {enr.projectGrade || "—"}
                        </p>
                      </div>
                      <div className="rounded-xl border border-[var(--border-subtle)] bg-white/[0.02] p-2.5">
                        <p className="text-[10px] uppercase tracking-wider text-[var(--muted)]">Quiz</p>
                        <p className="mt-0.5 font-mono text-base font-bold text-[var(--text)]">
                          {enr.quizGrade || "—"}
                        </p>
                      </div>
                      <div className="rounded-xl border border-[var(--border-subtle)] bg-white/[0.02] p-2.5">
                        <p className="text-[10px] uppercase tracking-wider text-[var(--muted)]">Bonus</p>
                        <p className="mt-0.5 font-mono text-base font-bold text-[var(--text)]">
                          {enr.bonusPoints || "0"}
                        </p>
                      </div>
                      <div className="rounded-xl border border-itiAccent/25 bg-itiAccent/5 p-2.5">
                        <p className="text-[10px] uppercase tracking-wider text-[var(--theme-accent)]">Total</p>
                        <p className="mt-0.5 font-mono text-base font-bold text-[var(--theme-accent)]">
                          {enr.total || "—"}
                        </p>
                      </div>
                    </div>

                    {/* Day-by-Day Attendance */}
                    {attendanceEntries.length > 0 && (
                      <div>
                        <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                          Attendance Breakdown
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {attendanceEntries.map(([day, val]) => (
                            <span
                              key={day}
                              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium ${attendancePill(val)}`}
                            >
                              <span className="opacity-75">{day}:</span>
                              <span className="font-semibold">{val || "—"}</span>
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Tasks */}
                    {taskEntries.length > 0 && (
                      <div>
                        <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                          Tasks
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {taskEntries.map(([task, val]) => (
                            <span
                              key={task}
                              className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-white/[0.03] px-2 py-1 font-mono text-[11px] text-[var(--text)]"
                            >
                              <span className="text-[var(--muted)]">{task}:</span>
                              <span className="font-semibold">{val || "—"}</span>
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Applications & Interviews Section */}
      {(tab === "overview" || tab === "applications") && (
        <section className="space-y-3">
          <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-[var(--text)]">
            <BookOpen className="h-4 w-4 text-sky-400" />
            Applications &amp; Interview History ({career.applications.length})
          </h2>

          {career.applications.length === 0 ? (
            <div className="glass-panel p-6 text-center text-xs text-[var(--muted)]">
              No application records found.
            </div>
          ) : (
            <div className="glass-panel overflow-hidden">
              <div className="overflow-x-auto">
                <table className="table-shell text-left">
                  <thead className="border-b border-[var(--border-subtle)] bg-[var(--panel-solid)]/95 text-xs uppercase text-[var(--muted)]">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Date</th>
                      <th className="px-4 py-3 font-semibold">Course</th>
                      <th className="px-4 py-3 font-semibold">University / Faculty</th>
                      <th className="px-4 py-3 font-semibold">Interview</th>
                      <th className="px-4 py-3 font-semibold">Round</th>
                      <th className="px-4 py-3 font-semibold text-right">Final Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {career.applications.map((app) => (
                      <tr key={app.rowNumber} className="row-glow border-b border-[var(--border-subtle)] last:border-0">
                        <td className="px-4 py-3 font-mono text-xs text-[var(--muted)]">{app.timestamp || "—"}</td>
                        <td className="px-4 py-3 font-semibold text-[var(--text)]">{app.course || "—"}</td>
                        <td className="px-4 py-3 text-xs text-[var(--muted)]">
                          {[app.university, app.faculty].filter(Boolean).join(" · ") || "—"}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge status={app.interviewStatus || "Pending"} />
                        </td>
                        <td className="px-4 py-3 text-xs text-[var(--text)]">{app.round || "—"}</td>
                        <td className="px-4 py-3 text-right">
                          <StatusBadge status={app.finalStatus || "—"} />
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

      {/* Exam Attempts Section */}
      {(tab === "overview" || tab === "exams") && (
        <section className="space-y-3">
          <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-[var(--text)]">
            <ClipboardCheck className="h-4 w-4 text-violet-400" />
            Exam Attempts ({exams.length})
          </h2>

          {exams.length === 0 ? (
            <div className="glass-panel p-6 text-center text-xs text-[var(--muted)]">
              No exam attempts recorded for this student.
            </div>
          ) : (
            <div className="glass-panel overflow-hidden">
              <div className="overflow-x-auto">
                <table className="table-shell text-left">
                  <thead className="border-b border-[var(--border-subtle)] bg-[var(--panel-solid)]/95 text-xs uppercase text-[var(--muted)]">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Course</th>
                      <th className="px-4 py-3 font-semibold">Score</th>
                      <th className="px-4 py-3 font-semibold">Pass Mark</th>
                      <th className="px-4 py-3 font-semibold">Flags</th>
                      <th className="px-4 py-3 font-semibold">Submitted</th>
                      <th className="px-4 py-3 font-semibold text-right">Result</th>
                    </tr>
                  </thead>
                  <tbody>
                    {exams.map((ex) => (
                      <tr key={ex.attemptId} className="row-glow border-b border-[var(--border-subtle)] last:border-0">
                        <td className="px-4 py-3 font-semibold text-[var(--text)]">{ex.course}</td>
                        <td className="px-4 py-3 font-mono text-sm font-bold text-[var(--text)]">
                          {ex.score} / {ex.maxScore}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-[var(--muted)]">{ex.passMark}</td>
                        <td className="px-4 py-3 text-xs">
                          {ex.screenChanges > 0 ? (
                            <span className="inline-flex items-center gap-1 text-amber-300">
                              <ShieldAlert className="h-3.5 w-3.5" /> {ex.screenChanges} tab switch(es)
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-emerald-300">
                              <CheckCircle2 className="h-3.5 w-3.5" /> Clean
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-[var(--muted)]">
                          {formatSafeDate(ex.submittedAt, true)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <StatusBadge status={formatExamStatusLabel(ex)} />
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

      {/* Certificates Section */}
      {(tab === "overview" || tab === "certificates") && (
        <section className="space-y-3">
          <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-[var(--text)]">
            <Award className="h-4 w-4 text-amber-400" />
            Certificates ({career.certificates.length})
          </h2>

          {career.certificates.length === 0 ? (
            <div className="glass-panel p-6 text-center text-xs text-[var(--muted)]">
              No certificates issued yet.
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {career.certificates.map((cert) => (
                <div key={cert.certificateId} className="glass-panel flex items-center justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <GraduationCap className="h-4 w-4 shrink-0 text-amber-400" />
                      <p className="truncate text-sm font-bold text-[var(--text)]">{cert.course}</p>
                      <StatusBadge status={cert.status} />
                    </div>
                    <p className="mt-1 truncate text-xs text-[var(--muted)]">
                      {cert.round} · ID <span className="font-mono">{cert.certificateId}</span>
                    </p>
                  </div>
                  <div className="print:hidden flex shrink-0 items-center gap-1.5">
                    {cert.status === "issued" && (
                      <button
                        type="button"
                        disabled={certBusy === `dl:${cert.certificateId}`}
                        onClick={() => handleDownloadCertificate(cert)}
                        className="btn-ghost h-8 px-2.5 text-xs"
                      >
                        <Download className="h-3.5 w-3.5" /> PDF
                      </button>
                    )}
                    {canIssueCertificates && cert.status === "issued" && (
                      <button
                        type="button"
                        disabled={certBusy === `revoke:${cert.certificateId}`}
                        onClick={() => handleRevokeCertificate(cert.certificateId)}
                        className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/20"
                      >
                        Revoke
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Linked Staff Profile (Dual-Identity: Admin / System Admin) */}
      {staffFullVisible && linkedStaff && (tab === "overview" || tab === "staff") && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-bold text-[var(--text)]">
              <ShieldCheck className="h-4 w-4 text-violet-300" />
              Staff / System Account ({linkedStaff.role.replace("_", " ")})
            </h3>
            {linkedStaff.canOpenUserProfile && (
              <Link
                href={`/admin/users/${encodeURIComponent(linkedStaff.email)}`}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--telemetry)] hover:underline"
              >
                Open full user profile <ExternalLink className="h-3 w-3" />
              </Link>
            )}
          </div>

          <div className="glass-panel p-5 space-y-4">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[var(--muted)]">
              <span className="inline-flex items-center gap-1.5 font-mono text-[var(--text)]">
                <Mail className="h-3.5 w-3.5 text-violet-300" /> {linkedStaff.email}
              </span>
              <span>Role: <strong className="capitalize text-[var(--text)]">{linkedStaff.role.replace("_", " ")}</strong></span>
              <span>Assigned Rounds: <strong className="text-[var(--text)]">{linkedStaff.assignedRounds.length}</strong></span>
              <span>Interview Scopes: <strong className="text-[var(--text)]">{linkedStaff.interviewAssignments.length}</strong></span>
            </div>

            {linkedStaff.assignedRounds.length > 0 && (
              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                  Assigned Classroom Rounds
                </p>
                <div className="flex flex-wrap gap-2">
                  {linkedStaff.assignedRounds.map((r) => (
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
              </div>
            )}

            {linkedStaff.interviewAssignments.length > 0 && (
              <div className="overflow-x-auto rounded-xl border border-[var(--border-subtle)]">
                <table className="table-shell text-left">
                  <thead className="border-b border-[var(--border-subtle)] bg-white/[0.03] text-[11px] uppercase text-[var(--muted)]">
                    <tr>
                      <th className="px-3 py-2">Interview Scope Course</th>
                      <th className="px-3 py-2">Dates</th>
                      <th className="px-3 py-2">University</th>
                      <th className="px-3 py-2">Faculty</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)] text-xs">
                    {linkedStaff.interviewAssignments.map((a) => (
                      <tr key={a.id}>
                        <td className="px-3 py-2 font-semibold text-[var(--text)]">{a.course || "All"}</td>
                        <td className="px-3 py-2 font-mono text-[var(--muted)]">
                          {a.startDate || "—"} – {a.endDate || "—"}
                        </td>
                        <td className="px-3 py-2 text-[var(--muted)]">{a.university || "All"}</td>
                        <td className="px-3 py-2 text-[var(--muted)]">{a.faculty || "All"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {linkedStaff.recentActivity.length > 0 && (
              <div className="overflow-x-auto rounded-xl border border-[var(--border-subtle)]">
                <table className="table-shell text-left">
                  <thead className="border-b border-[var(--border-subtle)] bg-white/[0.03] text-[11px] uppercase text-[var(--muted)]">
                    <tr>
                      <th className="px-3 py-2">Timestamp</th>
                      <th className="px-3 py-2">Action</th>
                      <th className="px-3 py-2">Round</th>
                      <th className="px-3 py-2">Detail</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)] text-xs">
                    {linkedStaff.recentActivity.slice(0, tab === "staff" ? 30 : 8).map((act, idx) => (
                      <tr key={`${act.at}-${idx}`}>
                        <td className="px-3 py-2 font-mono text-[var(--muted)]">
                          {formatSafeDate(act.at, true)}
                        </td>
                        <td className="px-3 py-2">
                          <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--text)]">
                            <Activity className="h-3 w-3 text-[var(--theme-accent)]" />
                            {act.action}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-[var(--text)]">{act.round || act.course || "—"}</td>
                        <td className="px-3 py-2 text-[var(--muted)]">{act.detail || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
