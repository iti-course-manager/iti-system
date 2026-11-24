"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { downloadCsv, toCsv } from "@/lib/dataManagerAnalyze";
import type { OverviewRound } from "@/lib/dashboardOverview";

/**
 * One-click CSV of the round-health table visible on screen. Client-side
 * only (Blob download). PII gate: rendered exclusively inside role-scoped
 * dashboards, so it can only export what the viewer is already allowed to
 * see (admins: all rounds; staff: assigned rounds).
 */
export function ExportSnapshotButton({ rounds }: { rounds: OverviewRound[] }) {
  const [done, setDone] = useState(false);

  const handleExport = () => {
    const headers = [
      "Round",
      "Course",
      "Total",
      "Pass",
      "Active",
      "Disqualified",
      "QuizAvg",
      "ProjectAvg",
      "TaskAvg",
      "AttendanceRate",
      "Finalized",
    ];
    const rows = rounds.map((r) => [
      r.name,
      r.course,
      String(r.total),
      String(r.pass),
      String(r.active),
      String(r.disqualified),
      r.averages.quizAvg === null ? "" : String(r.averages.quizAvg),
      r.averages.projectAvg === null ? "" : String(r.averages.projectAvg),
      r.averages.taskAvg === null ? "" : String(r.averages.taskAvg),
      r.averages.attendanceRate === null ? "" : String(r.averages.attendanceRate),
      r.finalized ? "yes" : "no",
    ]);
    const today = new Date().toISOString().slice(0, 10);
    downloadCsv(`dashboard-snapshot-${today}`, toCsv(headers, rows));
    setDone(true);
    setTimeout(() => setDone(false), 2000);
  };

  return (
    <button
      type="button"
      onClick={handleExport}
      className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-semibold text-zinc-200 transition-colors hover:bg-white/[0.08] active:scale-95"
    >
      <Download className="h-3.5 w-3.5" />
      {done ? "Downloaded" : "Export CSV"}
    </button>
  );
}
