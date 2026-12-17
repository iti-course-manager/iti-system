"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { ArrowUpRight, Download, Search } from "lucide-react";
import { exportStudentsToExcelAction } from "./actions";
import type { StudentCareer } from "@/lib/studentCareer";

const inputClass =
  "w-full rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2 text-sm text-zinc-100 outline-none transition-colors focus:border-itiAccent";

type CareerRow = {
  name: string;
  course: string;
  university: string;
  faculty: string;
  rounds: string;
  status: string;
  finalStatus: string;
  presentDays: number;
  totalDays: number;
  attendancePct: number;
  projectGrade: string;
  quizGrade: string;
  total: string;
  certificateCount: number;
  id: string;
};

export function MonitorTable({
  careers,
  courseOptions,
  universityOptions,
  facultyOptions,
}: {
  careers: StudentCareer[];
  courseOptions: string[];
  universityOptions: string[];
  facultyOptions: string[];
}) {
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ text: string; type: "success" | "error" } | null>(null);
  const [courseFilter, setCourseFilter] = useState("");
  const [universityFilter, setUniversityFilter] = useState("");
  const [facultyFilter, setFacultyFilter] = useState("");
  const [search, setSearch] = useState("");

  const rows = useMemo<CareerRow[]>(() => {
    return careers
      .filter((c) => {
        const latest = c.applications[0];
        if (courseFilter && latest?.course !== courseFilter) return false;
        if (universityFilter && latest?.university !== universityFilter) return false;
        if (facultyFilter && latest?.faculty !== facultyFilter) return false;
        if (search) {
          const q = search.toLowerCase();
          const haystack = [
            c.displayName,
            latest?.course,
            latest?.university,
            latest?.faculty,
            c.enrollments.map((e) => e.round).join(" "),
            c.enrollments.map((e) => e.status).join(" "),
            c.enrollments.map((e) => e.finalStatus).join(" "),
          ]
            .join(" ")
            .toLowerCase();
          if (!haystack.includes(q)) return false;
        }
        return true;
      })
      .map((c): CareerRow => {
        const latest = c.applications[0];
        const totalPresent = c.enrollments.reduce((s, e) => s + e.presentDays, 0);
        const totalDays = c.enrollments.reduce((s, e) => s + e.totalDays, 0);
        const attendancePct = totalDays > 0 ? Math.round((totalPresent / totalDays) * 100) : 0;
        return {
          id: c.nationalId || c.phone || c.displayName,
          name: c.displayName,
          course: latest?.course ?? "",
          university: latest?.university ?? "",
          faculty: latest?.faculty ?? "",
          rounds: c.enrollments.map((e) => e.round).join("; ") || "—",
          status: c.enrollments.map((e) => e.status).join("; ") || "—",
          finalStatus: c.enrollments.map((e) => e.finalStatus).join("; ") || "—",
          presentDays: totalPresent,
          totalDays,
          attendancePct,
          projectGrade: c.enrollments.map((e) => e.projectGrade).join("; ") || "—",
          quizGrade: c.enrollments.map((e) => e.quizGrade).join("; ") || "—",
          total: c.enrollments.map((e) => e.total).join("; ") || "—",
          certificateCount: c.summary.certificateCount,
        };
      });
  }, [careers, courseFilter, universityFilter, facultyFilter, search]);

  const handleExport = async () => {
    setMessage(null);
    startTransition(async () => {
      const visibleIds = new Set(rows.map((r) => r.id));
      const filteredCareers = careers.filter((c) =>
        visibleIds.has(c.nationalId || c.phone || c.displayName),
      );
      const result = await exportStudentsToExcelAction(filteredCareers);
      if (!result.success) {
        setMessage({ text: result.error || "Export failed.", type: "error" });
        return;
      }
      if (!result.xml || !result.filename) {
        setMessage({ text: "Export returned no data.", type: "error" });
        return;
      }
      const blob = new Blob([result.xml], { type: "application/vnd.ms-excel" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = result.filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setMessage({ text: `Exported ${rows.length} students to ${result.filename}.`, type: "success" });
    });
  };

  const statusBadge = (status: string) => {
    const s = String(status).toLowerCase();
    if (s === "pass" || s === "approved") {
      return <span className="inline-flex items-center rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-400">{status}</span>;
    }
    if (s === "reject" || s === "rejected" || s === "fail" || s === "disqualified") {
      return <span className="inline-flex items-center rounded-full border border-rose-500/40 bg-rose-500/10 px-2 py-0.5 text-[10px] font-medium text-rose-400">{status}</span>;
    }
    if (s === "waitlist") {
      return <span className="inline-flex items-center rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-400">{status}</span>;
    }
    return <span className="inline-flex items-center rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] font-medium text-zinc-400">{status}</span>;
  };

  return (
    <div className="space-y-4 p-4 sm:p-6">
      <div className="glass-panel hud-brackets mesh-crimson p-5">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-[var(--telemetry)]">
              STUDENT DIRECTORY // 360° PROFILES
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--text)]">
              Student Monitor &amp; Career Index
            </h1>
            <p className="mt-1 text-xs text-[var(--muted)]">
              Click any student name to open their full 360° profile, attendance, exams, certificates, and downloadable report.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--panel-solid)]/80 px-3 py-1.5 text-center">
              <p className="font-mono text-base font-bold text-[var(--text)]">{rows.length}</p>
              <p className="text-[10px] uppercase tracking-wider text-[var(--muted)]">Showing</p>
            </div>
            <button
              type="button"
              disabled={isPending || rows.length === 0}
              onClick={handleExport}
              className="btn-blood h-10 px-4 text-xs disabled:opacity-50"
            >
              <Download className="h-4 w-4" /> Export to Excel
            </button>
          </div>
        </div>
      </div>

      {message && (
        <div
          key={message.text}
          className={`rounded-xl border p-3 text-sm font-medium animate-pop ${message.type === "success" ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-300" : "border-rose-500/25 bg-rose-500/10 text-rose-300"}`}
          role="alert"
          aria-live="polite"
        >
          {message.text}
        </div>
      )}

      {/* Filters */}
      <div className="glass-panel hud-ring noise-overlay mesh-ghost animate-rise p-4 space-y-3">
        <div className="grid gap-3 sm:grid-cols-4 lg:grid-cols-6 items-end">
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-zinc-500">Course</label>
            <select
              className={inputClass}
              value={courseFilter}
              onChange={(e) => setCourseFilter(e.target.value)}
            >
              <option value="">All courses</option>
              {courseOptions.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-zinc-500">University</label>
            <select
              className={inputClass}
              value={universityFilter}
              onChange={(e) => setUniversityFilter(e.target.value)}
            >
              <option value="">All universities</option>
              {universityOptions.map((u) => (
                <option key={u} value={u}>{u}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-zinc-500">Faculty</label>
            <select
              className={inputClass}
              value={facultyFilter}
              onChange={(e) => setFacultyFilter(e.target.value)}
            >
              <option value="">All faculties</option>
              {facultyOptions.map((f) => (
                <option key={f} value={f}>{f}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-zinc-500">Search</label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-500" />
              <input
                className={`${inputClass} pl-9`}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Name, round, status…"
              />
            </div>
          </div>
        </div>
        <p className="text-[11px] text-zinc-500">
          {rows.length} of {careers.length} students matching filters.
        </p>
      </div>

      {/* Table */}
      <div className="glass-panel hud-ring noise-overlay animate-rise overflow-hidden">
        <div className="overflow-x-auto">
          <table className="table-shell text-left min-w-full">
            <thead className="sticky top-0 z-10 border-b border-white/[0.06] bg-[var(--panel-solid)]/95 text-xs uppercase text-zinc-500 shadow-md backdrop-blur-xl">
              <tr>
                <th className="sticky left-0 z-20 border-r border-white/[0.08] bg-[var(--panel-solid)] px-4 py-3 font-semibold">Student</th>
                <th className="px-4 py-3 font-semibold">Course</th>
                <th className="px-4 py-3 font-semibold">University</th>
                <th className="px-4 py-3 font-semibold">Faculty</th>
                <th className="px-4 py-3 font-semibold">Rounds</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold text-right">Present</th>
                <th className="px-4 py-3 font-semibold text-right">Attend %</th>
                <th className="px-4 py-3 font-semibold text-right">Project</th>
                <th className="px-4 py-3 font-semibold text-right">Quiz</th>
                <th className="px-4 py-3 font-semibold text-right">Total</th>
                <th className="px-4 py-3 font-semibold text-right">Certs</th>
                <th className="px-4 py-3 font-semibold text-right">Final Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={13} className="px-4 py-8 text-center text-xs text-zinc-500">
                    No students match the current filters.
                  </td>
                </tr>
              ) : (
                rows.map((row) => (
                  <tr key={row.id} className="row-glow border-b border-white/[0.05] transition-colors duration-150 last:border-0 hover:bg-white/[0.03]">
                    <td className="sticky left-0 z-10 border-r border-white/[0.08] bg-[var(--panel-solid)] px-4 py-3 font-medium text-zinc-100">
                      <Link
                        href={`/students/${encodeURIComponent(row.id)}`}
                        className="group inline-flex items-center gap-1.5 text-[var(--text)] transition-colors hover:text-[var(--theme-accent)]"
                      >
                        <span className="underline-offset-4 group-hover:underline">{row.name}</span>
                        <ArrowUpRight className="h-3.5 w-3.5 shrink-0 opacity-40 transition-all group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100" />
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-zinc-300">{row.course}</td>
                    <td className="px-4 py-3 text-zinc-300">{row.university}</td>
                    <td className="px-4 py-3 text-zinc-300">{row.faculty}</td>
                    <td className="px-4 py-3 text-zinc-300 text-xs">{row.rounds}</td>
                    <td className="px-4 py-3">{statusBadge(row.status)}</td>
                    <td className="px-4 py-3 text-right text-zinc-300">{row.presentDays}/{row.totalDays}</td>
                    <td className="px-4 py-3 text-right text-zinc-300">{row.attendancePct}%</td>
                    <td className="px-4 py-3 text-right text-zinc-300">{row.projectGrade}</td>
                    <td className="px-4 py-3 text-right text-zinc-300">{row.quizGrade}</td>
                    <td className="px-4 py-3 text-right text-zinc-300">{row.total}</td>
                    <td className="px-4 py-3 text-right text-zinc-300">{row.certificateCount}</td>
                    <td className="px-4 py-3 text-right">{statusBadge(row.finalStatus)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
