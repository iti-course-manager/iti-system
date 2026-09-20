import { AlertTriangle, CalendarCheck, ClipboardList, Users } from "lucide-react";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { StatCard } from "@/components/ui/stat-card";
import { getRequiredSession } from "@/lib/session";
import { readCourseSheet } from "@/lib/googleSheets";

export default async function CoordinatorDashboardPage() {
  const session = await getRequiredSession();
  
  let studentsCount = 0;
  let flaggedCount = 0;
  let activeCourseTitle = "No Active Course";

  const rosterSheetId = process.env.COURSE_ROSTER_SHEET_ID;
  if (rosterSheetId) {
    try {
      // For title, we could read spreadsheet metadata, but we'll just set it to active roster
      activeCourseTitle = "Active Course Roster";
      
      const rosterRows = await readCourseSheet(rosterSheetId, "Sheet1!A:Z");
      if (rosterRows.length > 1) {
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
          
          if (absentCount >= 2 || missedTasksCount >= 2) {
            flaggedCount++;
          }
        });
      }
    } catch (e) {
      console.error("Failed to fetch coordinator roster:", e);
    }
  }

  return (
    <DashboardShell role={session.user.role} name={session.user.name} title="Coordinator Dashboard">
      <p className="mb-6 text-sm text-slate-400">
        You can record attendance and enter grades for all tasks.
        System settings are locked.
      </p>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Assigned course" value={activeCourseTitle} icon={ClipboardList} />
        <StatCard label="Students" value={studentsCount} icon={Users} />
        <StatCard label="Attendance Tracking" value="Live" icon={CalendarCheck} />
        <StatCard
          label="Flagged"
          value={flaggedCount}
          icon={AlertTriangle}
        />
      </div>
    </DashboardShell>
  );
}
