import { AlertTriangle, GraduationCap, Settings, Users } from "lucide-react";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { StatCard } from "@/components/ui/stat-card";
import { getRequiredSession } from "@/lib/session";
import { readMainRegistrationSheet, readCourseSheet } from "@/lib/googleSheets";
import { DEFAULT_SETTINGS } from "@/lib/constants";
import { AdminAnalytics } from "./admin-analytics";
import { normalizeCourseName } from "@/lib/normalizeCourse";

export default async function AdminDashboardPage() {
  const session = await getRequiredSession();
  if (!['admin', 'system_admin'].includes(session.user.role)) {
    const { redirect } = await import("next/navigation");
    const { homePathForRole } = await import("@/lib/auth");
    redirect(homePathForRole(session.user.role));
  }

  let registeredCount = 0;
  let activeCoursesCount = 0;
  let coursesList = "No active courses";
  let disqualifiedCount = 0;

  const mainSpreadsheetId = process.env.MAIN_SPREADSHEET_ID;
  const rosterSheetId = process.env.COURSE_ROSTER_SHEET_ID;

  const safe = async <T,>(promise: Promise<T>, label: string): Promise<T | undefined> => {
    try {
      return await promise;
    } catch (error) {
      console.error(`Failed to fetch ${label}:`, error);
      return undefined;
    }
  };

  const settings = DEFAULT_SETTINGS;

  // Fetch both sheets in parallel; compute after.
  const [allRows, rosterRows] = await Promise.all([
    safe(
      mainSpreadsheetId ? readMainRegistrationSheet(mainSpreadsheetId) : Promise.resolve([] as string[][]),
      "main registration sheet"
    ),
    safe(
      rosterSheetId ? readCourseSheet(rosterSheetId, "Sheet1!A:Z") : Promise.resolve([] as string[][]),
      "roster sheet"
    ),
  ]);

  if (allRows) {
    registeredCount = allRows.length;

    const uniqueCourses = Array.from(new Set(allRows.map(r => normalizeCourseName(r[9])).filter(Boolean)));

    if (uniqueCourses.length > 0) {
      activeCoursesCount = uniqueCourses.length;
      coursesList = `${uniqueCourses.length} active tracks`;
    }
  }

  if (rosterRows && rosterRows.length > 1) {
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

      if (absentCount >= settings.disqualifyAfterAbsences || missedTasksCount >= settings.disqualifyAfterMissedTasks) {
        disqualifiedCount++;
      }
    });
  }

  return (
    <DashboardShell role={session.user.role} name={session.user.name} title="Admin Control Panel">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-6">
        <div className="lg:col-span-4">
          <StatCard label="Registered students" value={registeredCount} hint={coursesList} icon={Users} index={0} hero tone="crimson" />
        </div>
        <div className="flex flex-col gap-4 lg:col-span-2">
          <div className="flex-1">
            <StatCard label="Disqualified" value={disqualifiedCount} hint={`Absent ≥ ${settings.disqualifyAfterAbsences} · missed tasks ≥ ${settings.disqualifyAfterMissedTasks}`} icon={AlertTriangle} index={1} tone="alert" />
          </div>
          <div className="flex-1">
            <StatCard label="Active courses" value={activeCoursesCount} icon={GraduationCap} index={2} tone="ghost" />
          </div>
        </div>
      </div>

      <div className="mt-4">
        <AdminAnalytics data={allRows ?? []} />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-6">
        <div className="lg:col-span-2">
          <StatCard label="Configurable rules" value="Live" hint="Attendance, bonus, task count" icon={Settings} index={5} tone="ghost" />
        </div>
        <section className="glass-panel hud-ring noise-overlay mesh-ghost p-6 lg:col-span-4">
          <h2 className="relative z-[2] font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
            Scoring Engine Reference
          </h2>
          <p className="relative z-[2] mt-3 font-mono text-sm leading-relaxed text-rose-300/90 md:text-[15px]">
            Total = (Bonus × {settings.bonusMultiplier}) + (Attendance × {settings.attendancePoints}) + Project + Exam + Σ(Tasks)
          </p>
          <ul className="relative z-[2] mt-4 grid gap-x-6 gap-y-1.5 text-[13px] text-zinc-400 md:grid-cols-2">
            <li className="flex gap-2"><span className="text-rose-500">▸</span>Attendance states: Present, Absent, Excused.</li>
            <li className="flex gap-2"><span className="text-rose-500">▸</span>Rule 1: Absent ≥ {settings.disqualifyAfterAbsences} days flags Disqualified.</li>
            <li className="flex gap-2"><span className="text-rose-500">▸</span>Rule 2: Missed tasks (0 or empty) ≥ {settings.disqualifyAfterMissedTasks} flags Disqualified.</li>
            <li className="flex gap-2"><span className="text-rose-500">▸</span>All formulas calculate server-side before syncing to Sheets.</li>
          </ul>
        </section>
      </div>
    </DashboardShell>
  );
}
