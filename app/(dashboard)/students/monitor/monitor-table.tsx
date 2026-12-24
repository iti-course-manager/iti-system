"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { ArrowUpRight, Download, Search } from "lucide-react";
import { exportStudentsToExcelAction } from "./actions";
import type { StudentCareer } from "@/lib/studentCareer";
import {
  ColumnResizeHandle,
  ResetColumnWidthsButton,
  useResizableColumns,
  type ColumnDef,
} from "@/components/ui/resizable-columns";

const inputClass =
  "w-full rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2 text-sm text-zinc-100 outline-none transition-colors focus:border-itiAccent";

type CareerRow = {
  rowKey: string;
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

  const columns = useMemo<ColumnDef[]>(
    () => [
      { key: "student", defaultWidth: 210, minWidth: 120 },
      { key: "course", defaultWidth: 175, minWidth: 100 },
      { key: "university", defaultWidth: 165, minWidth: 100 },
      { key: "faculty", defaultWidth: 155, minWidth: 100 },
      { key: "rounds", defaultWidth: 85, minWidth: 72 },
      { key: "status", defaultWidth: 115, minWidth: 85 },
      { key: "present", defaultWidth: 90, minWidth: 72 },
      { key: "attend", defaultWidth: 95, minWidth: 75 },
      { key: "project", defaultWidth: 90, minWidth: 72 },
      { key: "quiz", defaultWidth: 85, minWidth: 72 },
      { key: "total", defaultWidth: 90, minWidth: 72 },
      { key: "certs", defaultWidth: 80, minWidth: 72 },
      { key: "finalStatus", defaultWidth: 125, minWidth: 90 },
    ],
    [],
  );

  const {
    widths,
    totalWidth,
    hasCustomWidths,
    activeKey,
    startResize,
    stepResize,
    resetColumn,
    resetAll,
    tableResizeProps,
  } = useResizableColumns("student-monitor", columns);

  const filteredCareers = useMemo<StudentCareer[]>(() => {
    return careers.filter((c) => {
      if (courseFilter && !c.applications.some((a) => a.course === courseFilter)) return false;
      if (universityFilter && !c.applications.some((a) => a.university === universityFilter)) return false;
      if (facultyFilter && !c.applications.some((a) => a.faculty === facultyFilter)) return false;
      if (search) {
        const q = search.toLowerCase();
        const haystack = [
          c.displayName,
          ...c.applications.flatMap((a) => [a.course, a.university, a.faculty]),
          ...c.enrollments.flatMap((e) => [e.round, e.status, e.finalStatus]),
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [careers, courseFilter, universityFilter, facultyFilter, search]);

  const rows = useMemo<CareerRow[]>(() => {
    return filteredCareers.map((c, idx): CareerRow => {
      const latest = c.applications[0];
      const baseId = c.nationalId || c.phone || "";
      const totalPresent = c.enrollments.reduce((s, e) => s + e.presentDays, 0);
      const totalDays = c.enrollments.reduce((s, e) => s + e.totalDays, 0);
      const attendancePct = totalDays > 0 ? Math.round((totalPresent / totalDays) * 100) : 0;
      return {
        rowKey: `${baseId || c.displayName}::${idx}`,
        id: baseId,
        name: c.displayName,
        course: latest?.course ?? "",
        university: latest?.university ?? "",
        faculty: latest?.faculty ?? "",
        rounds: c.enrollments.map((e) => e.round).filter(Boolean).join("; ") || "—",
        status: c.enrollments.map((e) => e.status).filter(Boolean).join("; ") || "—",
        finalStatus: c.enrollments.map((e) => e.finalStatus).filter(Boolean).join("; ") || "—",
        presentDays: totalPresent,
        totalDays,
        attendancePct,
        projectGrade: c.enrollments.map((e) => e.projectGrade).filter(Boolean).join("; ") || "—",
        quizGrade: c.enrollments.map((e) => e.quizGrade).filter(Boolean).join("; ") || "—",
        total: c.enrollments.map((e) => e.total).filter(Boolean).join("; ") || "—",
        certificateCount: c.summary.certificateCount,
      };
    });
  }, [filteredCareers]);

  const handleExport = async () => {
    setMessage(null);
    startTransition(async () => {
      try {
        const result = await exportStudentsToExcelAction(filteredCareers);
        if (!result.success) {
          setMessage({ text: result.error || "Export failed.", type: "error" });
          return;
        }
        if (!result.xml || !result.filename) {
          setMessage({ text: "Export returned no data.", type: "error" });
          return;
        }
        const blob = new Blob([result.xml], { type: "application/vnd.ms-excel;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = result.filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        setMessage({ text: `Exported ${filteredCareers.length} students to ${result.filename}.`, type: "success" });
      } catch {
        setMessage({ text: "Export failed. Please try again.", type: "error" });
      }
    });
  };

  const statusBadge = (status: string) => {
    const parts = String(status || "").split(";").map((p) => p.trim()).filter(Boolean);
    if (parts.length === 0 || (parts.length === 1 && parts[0] === "—")) {
      return <span className="inline-flex items-center rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] font-medium text-zinc-400">—</span>;
    }
    return (
      <span className="inline-flex flex-wrap gap-1">
        {parts.map((part, idx) => {
          const s = part.toLowerCase();
          if (s === "pass" || s === "approved") {
            return <span key={`${part}-${idx}`} className="inline-flex items-center rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-400">{part}</span>;
          }
          if (s === "reject" || s === "rejected" || s === "fail" || s === "disqualified") {
            return <span key={`${part}-${idx}`} className="inline-flex items-center rounded-full border border-rose-500/40 bg-rose-500/10 px-2 py-0.5 text-[10px] font-medium text-rose-400">{part}</span>;
          }
          if (s === "waitlist") {
            return <span key={`${part}-${idx}`} className="inline-flex items-center rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-400">{part}</span>;
          }
          return <span key={`${part}-${idx}`} className="inline-flex items-center rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] font-medium text-zinc-400">{part}</span>;
        })}
      </span>
    );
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
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] text-zinc-500">
            {rows.length} of {careers.length} students matching filters.
          </p>
          <ResetColumnWidthsButton show={hasCustomWidths} onReset={resetAll} />
        </div>
      </div>

      {/* Table */}
      <div className="glass-panel hud-ring noise-overlay animate-rise overflow-hidden">
        <div className="overflow-x-auto">
          <table
            {...tableResizeProps}
            data-resizable-managed="true"
            className="table-shell table-fixed text-left"
            style={{ width: totalWidth, minWidth: "100%" }}
          >
            <colgroup>
              {columns.map((col) => (
                <col key={col.key} style={{ width: widths[col.key] }} />
              ))}
            </colgroup>
            <thead className="sticky top-0 z-10 border-b border-white/[0.06] bg-[var(--panel-solid)]/95 text-xs uppercase text-zinc-500 shadow-md backdrop-blur-xl">
              <tr>
                <th className="sticky left-0 z-20 border-r border-white/[0.08] bg-[var(--panel-solid)] px-4 py-3 font-semibold">
                  <span className="block truncate">Student</span>
                  <ColumnResizeHandle colKey="student" label="Student" active={activeKey === "student"} onStartResize={startResize} onReset={resetColumn} onStep={stepResize} />
                </th>
                <th className="relative px-4 py-3 font-semibold">
                  <span className="block truncate">Course</span>
                  <ColumnResizeHandle colKey="course" label="Course" active={activeKey === "course"} onStartResize={startResize} onReset={resetColumn} onStep={stepResize} />
                </th>
                <th className="relative px-4 py-3 font-semibold">
                  <span className="block truncate">University</span>
                  <ColumnResizeHandle colKey="university" label="University" active={activeKey === "university"} onStartResize={startResize} onReset={resetColumn} onStep={stepResize} />
                </th>
                <th className="relative px-4 py-3 font-semibold">
                  <span className="block truncate">Faculty</span>
                  <ColumnResizeHandle colKey="faculty" label="Faculty" active={activeKey === "faculty"} onStartResize={startResize} onReset={resetColumn} onStep={stepResize} />
                </th>
                <th className="relative px-4 py-3 font-semibold">
                  <span className="block truncate">Rounds</span>
                  <ColumnResizeHandle colKey="rounds" label="Rounds" active={activeKey === "rounds"} onStartResize={startResize} onReset={resetColumn} onStep={stepResize} />
                </th>
                <th className="relative px-4 py-3 font-semibold">
                  <span className="block truncate">Status</span>
                  <ColumnResizeHandle colKey="status" label="Status" active={activeKey === "status"} onStartResize={startResize} onReset={resetColumn} onStep={stepResize} />
                </th>
                <th className="relative px-4 py-3 font-semibold text-right">
                  <span className="block truncate">Present</span>
                  <ColumnResizeHandle colKey="present" label="Present" active={activeKey === "present"} onStartResize={startResize} onReset={resetColumn} onStep={stepResize} />
                </th>
                <th className="relative px-4 py-3 font-semibold text-right">
                  <span className="block truncate">Attend %</span>
                  <ColumnResizeHandle colKey="attend" label="Attend %" active={activeKey === "attend"} onStartResize={startResize} onReset={resetColumn} onStep={stepResize} />
                </th>
                <th className="relative px-4 py-3 font-semibold text-right">
                  <span className="block truncate">Project</span>
                  <ColumnResizeHandle colKey="project" label="Project" active={activeKey === "project"} onStartResize={startResize} onReset={resetColumn} onStep={stepResize} />
                </th>
                <th className="relative px-4 py-3 font-semibold text-right">
                  <span className="block truncate">Quiz</span>
                  <ColumnResizeHandle colKey="quiz" label="Quiz" active={activeKey === "quiz"} onStartResize={startResize} onReset={resetColumn} onStep={stepResize} />
                </th>
                <th className="relative px-4 py-3 font-semibold text-right">
                  <span className="block truncate">Total</span>
                  <ColumnResizeHandle colKey="total" label="Total" active={activeKey === "total"} onStartResize={startResize} onReset={resetColumn} onStep={stepResize} />
                </th>
                <th className="relative px-4 py-3 font-semibold text-right">
                  <span className="block truncate">Certs</span>
                  <ColumnResizeHandle colKey="certs" label="Certs" active={activeKey === "certs"} onStartResize={startResize} onReset={resetColumn} onStep={stepResize} />
                </th>
                <th className="relative px-4 py-3 font-semibold text-right">
                  <span className="block truncate">Final Status</span>
                  <ColumnResizeHandle colKey="finalStatus" label="Final Status" active={activeKey === "finalStatus"} onStartResize={startResize} onReset={resetColumn} onStep={stepResize} />
                </th>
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
                  <tr key={row.rowKey} className="row-glow border-b border-white/[0.05] transition-colors duration-150 last:border-0 hover:bg-white/[0.03]">
                    <td className="sticky left-0 z-10 overflow-hidden border-r border-white/[0.08] bg-[var(--panel-solid)] px-4 py-3 font-medium text-zinc-100">
                      {row.id ? (
                        <Link
                          href={`/students/${encodeURIComponent(row.id)}`}
                          className="group inline-flex max-w-full items-center gap-1.5 text-[var(--text)] transition-colors hover:text-[var(--theme-accent)]"
                        >
                          <span className="truncate underline-offset-4 group-hover:underline">{row.name}</span>
                          <ArrowUpRight className="h-3.5 w-3.5 shrink-0 opacity-40 transition-all group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100" />
                        </Link>
                      ) : (
                        <span className="block truncate text-[var(--text)]">{row.name}</span>
                      )}
                    </td>
                    <td className="overflow-hidden break-words px-4 py-3 text-zinc-300">{row.course}</td>
                    <td className="overflow-hidden break-words px-4 py-3 text-zinc-300">{row.university}</td>
                    <td className="overflow-hidden break-words px-4 py-3 text-zinc-300">{row.faculty}</td>
                    <td className="overflow-hidden break-words px-4 py-3 text-xs text-zinc-300">{row.rounds}</td>
                    <td className="overflow-hidden px-4 py-3">{statusBadge(row.status)}</td>
                    <td className="overflow-hidden px-4 py-3 text-right text-zinc-300">{row.presentDays}/{row.totalDays}</td>
                    <td className="overflow-hidden px-4 py-3 text-right text-zinc-300">{row.attendancePct}%</td>
                    <td className="overflow-hidden break-words px-4 py-3 text-right text-zinc-300">{row.projectGrade}</td>
                    <td className="overflow-hidden break-words px-4 py-3 text-right text-zinc-300">{row.quizGrade}</td>
                    <td className="overflow-hidden break-words px-4 py-3 text-right text-zinc-300">{row.total}</td>
                    <td className="overflow-hidden px-4 py-3 text-right text-zinc-300">{row.certificateCount}</td>
                    <td className="overflow-hidden break-words px-4 py-3 text-right">{statusBadge(row.finalStatus)}</td>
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
