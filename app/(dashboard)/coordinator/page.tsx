import { AlertTriangle, CalendarCheck, ClipboardList, Users } from "lucide-react";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { StatCard } from "@/components/ui/stat-card";
import { getRequiredSession } from "@/lib/session";
import { readCourseSheet } from "@/lib/googleSheets";
import { DEFAULT_SETTINGS } from "@/lib/constants";

export default async function CoordinatorDashboardPage() {
  const session = await getRequiredSession();
  
  let studentsCount = 0;
  let flaggedCount = 0;
  let activeCourseTitle = "No Active Course";

  const rosterSheetId = process.env.COURSE_ROSTER_SHEET_ID;

  // Fetch settings and the roster in parallel; compute after.
  const safe = async <T,>(promise: Promise<T>, label: string): Promise<T | undefined> => {
    try {
      return await promise;
    } catch (error) {
      console.error(`Failed to fetch ${label}:`, error);
      return undefined;
    }
  };

  const settings = DEFAULT_SETTINGS;

  const [rosterRows] = await Promise.all([
    safe(
      rosterSheetId ? readCourseSheet(rosterSheetId, "Sheet1!A:Z") : Promise.resolve([] as string[][]),
      "coordinator roster"
    ),
  ]);

  if (rosterRows && rosterRows.length > 1) {
    // For title, we could read spreadsheet metadata, but we'll just set it to active roster
    activeCourseTitle = "Active Course Roster";
    studentsCount = rosterRows.length - 1;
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
        flaggedCount++;
      }
    });
  }

  return (
    <DashboardShell role={session.user.role} name={session.user.name} title="Coordinator Dashboard">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-6">
        <div className="lg:col-span-4">
          <StatCard label="Students" value={studentsCount} hint={activeCourseTitle} icon={Users} index={0} hero tone="crimson" />
        </div>
        <div className="flex flex-col gap-4 lg:col-span-2">
          <div className="flex-1">
            <StatCard label="Flagged" value={flaggedCount} icon={AlertTriangle} index={1} tone="alert" />
          </div>
          <div className="flex-1">
            <StatCard label="Attendance Tracking" value="Live" icon={CalendarCheck} index={2} tone="ghost" />
          </div>
        </div>
        <div className="lg:col-span-6">
          <StatCard label="Assigned course" value={activeCourseTitle} icon={ClipboardList} index={3} tone="ghost" />
        </div>
      </div>
    </DashboardShell>
  );
}
