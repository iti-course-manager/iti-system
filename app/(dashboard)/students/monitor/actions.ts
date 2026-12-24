"use server";

import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { buildSpreadsheetML, toExcelFilename } from "@/lib/excelExport";
import { logActivity } from "@/lib/activityLogStore";
import { type StudentCareer } from "@/lib/studentCareer";

export async function exportStudentsToExcelAction(careers: StudentCareer[]): Promise<{
  success: boolean;
  error?: string;
  xml?: string;
  filename?: string;
}> {
  const session = await getServerSession(authOptions);
  if (!session) {
    return { success: false, error: "Unauthorized" };
  }
  const role = session.user.role;
  if (!["admin", "system_admin"].includes(role)) {
    return { success: false, error: "Unauthorized" };
  }
  if (!Array.isArray(careers) || careers.length > 5000) {
    return { success: false, error: "Invalid export payload (max 5,000 rows)." };
  }

  const headers = [
    "Name",
    "Course",
    "University",
    "Faculty",
    "Round",
    "Status",
    "Final Status",
    "Present Days",
    "Total Days",
    "Attendance %",
    "Project",
    "Quiz",
    "Total",
    "Certificates",
  ];

  const rows = careers.map((c) => {
    const latest = c.applications[0];
    const attendancePct =
      c.enrollments.length > 0
        ? Math.round(
            (c.enrollments.reduce((s, e) => s + e.presentDays, 0) /
              Math.max(1, c.enrollments.reduce((s, e) => s + e.totalDays, 0))) *
              100,
          )
        : 0;
    // Keep legitimate 0 grades; only drop absent values.
    const joinPresent = (values: (number | string | null | undefined)[]) =>
      values
        .filter((v) => v !== null && v !== undefined && v !== "")
        .join("; ");
    return [
      c.displayName,
      latest?.course ?? "",
      latest?.university ?? "",
      latest?.faculty ?? "",
      c.enrollments.map((e) => e.round).filter(Boolean).join("; ") || "",
      c.enrollments.map((e) => e.status).filter(Boolean).join("; ") || "",
      c.enrollments.map((e) => e.finalStatus).filter(Boolean).join("; ") || "",
      c.enrollments.reduce((s, e) => s + e.presentDays, 0),
      c.enrollments.reduce((s, e) => s + e.totalDays, 0),
      `${attendancePct}%`,
      joinPresent(c.enrollments.map((e) => e.projectGrade)),
      joinPresent(c.enrollments.map((e) => e.quizGrade)),
      joinPresent(c.enrollments.map((e) => e.total)),
      c.summary.certificateCount,
    ];
  });

  const xml = buildSpreadsheetML(headers, rows, "StudentMonitor");
  await logActivity({
    actor: String(session.user.email || ""),
    action: "download",
    round: "",
    detail: `excel: Student monitor (${rows.length} rows)`,
  });
  return {
    success: true,
    xml,
    filename: toExcelFilename("student-monitor"),
  };
}
