import { AlertTriangle, GraduationCap, Settings, Users } from "lucide-react";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { StatCard } from "@/components/ui/stat-card";
import { getRequiredSession } from "@/lib/session";
import { readMainRegistrationSheet, readCourseSheet } from "@/lib/googleSheets";
import { AdminSettings } from "./admin-settings";
import { AdminAnalytics } from "./admin-analytics";
import { normalizeCourseName } from "@/lib/normalizeCourse";

export default async function AdminDashboardPage() {
  const session = await getRequiredSession();
  if (session.user.role !== "admin" && session.user.role !== "system_admin") {
    const { redirect } = await import("next/navigation");
    const { homePathForRole } = await import("@/lib/auth");
    redirect(homePathForRole(session.user.role));
  }

  let registeredCount = 0;
  let activeCoursesCount = 0;
  let coursesList = "No active courses";
  let disqualifiedCount = 0;
  let allRows: string[][] = [];
  
  const mainSpreadsheetId = process.env.MAIN_SPREADSHEET_ID;
  if (mainSpreadsheetId) {
    try {
      const rows = await readMainRegistrationSheet(mainSpreadsheetId);
      allRows = rows;
      registeredCount = rows.length;
      
      const uniqueCourses = Array.from(new Set(rows.map(r => normalizeCourseName(r[9])).filter(Boolean)));
      
      if (uniqueCourses.length > 0) {
        activeCoursesCount = uniqueCourses.length;
        coursesList = `${uniqueCourses.length} active tracks`;
      }
    } catch (e) {
      console.error("Failed to fetch main registration sheet:", e);
    }
  }

  const rosterSheetId = process.env.COURSE_ROSTER_SHEET_ID;
  if (rosterSheetId) {
    try {
      const rosterRows = await readCourseSheet(rosterSheetId, "Sheet1!A:Z");
      if (rosterRows.length > 1) {
        const headers = rosterRows[0].map(h => h.toLowerCase().trim());
        const attendanceColumns = headers.map((h, i) => h.includes("attendance") ? i : -1).filter(i => i !== -1);
        const taskColumns = headers.map((h, i) => h.includes("task") ? i : -1).filter(i => i !== -1);
        
        rosterRows.slice(1).forEach(row => {
          let absentCount = 0;
          attendanceColumns.forEach(idx => {
            if ((row[idx] || "").toLowerCase() === "absent") absentCount++;
          });
          
          let missedTasksCount = 0;
          taskColumns.forEach(idx => {
            const val = row[idx];
            if (!val || val.trim() === "" || val === "0") missedTasksCount++;
          });
          
          if (absentCount >= 2 || missedTasksCount >= 2) {
            disqualifiedCount++;
          }
        });
      }
    } catch (e) {
      console.error("Failed to fetch roster for disqualified count:", e);
    }
  }

  return (
    <DashboardShell role={session.user.role} name={session.user.name} title="Admin Control Panel">
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Registered students" value={registeredCount} icon={Users} />
        <StatCard label="Active courses" value={activeCoursesCount} hint={coursesList} icon={GraduationCap} />
        <StatCard label="Disqualified" value={disqualifiedCount} hint="Absent ≥ 2 or missed tasks ≥ 2" icon={AlertTriangle} />
        <StatCard label="Configurable rules" value="Live" hint="Attendance, bonus, task count" icon={Settings} />
      </div>

      <AdminAnalytics data={allRows} />

      <AdminSettings />

      <section className="mt-8 rounded-2xl border border-slate-800 bg-slate-900 p-6">
        <h2 className="text-base font-semibold text-slate-100">Scoring Engine Reference</h2>
        <p className="mt-2 text-sm text-slate-400">
          Total Score = (Bonus Points × 2) + (Attendance Days × 10) + Project Grade + Exam Grade + Σ(Task Grades)
        </p>
        <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-slate-400">
          <li>Attendance states: Present, Absent, Excused.</li>
          <li>Rule 1: Absent ≥ 2 days automatically flags the student as Disqualified.</li>
          <li>Rule 2: Missed tasks (0 or empty) ≥ 2 automatically flags the student as Disqualified.</li>
          <li>All grading formulas calculate exclusively server-side before syncing to Google Sheets to ensure data integrity.</li>
        </ul>
      </section>
    </DashboardShell>
  );
}
