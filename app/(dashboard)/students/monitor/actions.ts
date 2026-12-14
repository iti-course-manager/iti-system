"use server";

import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { buildSpreadsheetML, toExcelFilename } from "@/lib/excelExport";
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
  if (!["admin", "system_admin", "instructor", "coordinator"].includes(role)) {
    return { success: false, error: "Unauthorized" };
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
    return [
      c.displayName,
      latest?.course ?? "",
      latest?.university ?? "",
      latest?.faculty ?? "",
      c.enrollments.map((e) => e.round).join("; ") || "",
      c.enrollments.map((e) => e.status).join("; ") || "",
      c.enrollments.map((e) => e.finalStatus).join("; ") || "",
      c.summary.coursePasses + c.summary.courseFails > 0
        ? c.enrollments.reduce((s, e) => s + e.presentDays, 0)
        : "",
      c.enrollments.reduce((s, e) => s + e.totalDays, 0),
      `${attendancePct}%`,
      c.enrollments.map((e) => e.projectGrade).join("; ") || "",
      c.enrollments.map((e) => e.quizGrade).join("; ") || "",
      c.enrollments.map((e) => e.total).join("; ") || "",
      c.summary.certificateCount,
    ];
  });

  const xml = buildSpreadsheetML(headers, rows, "StudentMonitor");
  return {
    success: true,
    xml,
    filename: toExcelFilename("student-monitor"),
  };
}
