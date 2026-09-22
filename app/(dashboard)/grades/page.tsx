import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getRequiredSession } from "@/lib/session";
import { readCourseSheet, getMainSheetTabs } from "@/lib/googleSheets";
import { GradesClient } from "./grades-client";
import { ClassroomFilter } from "../classroom/classroom-filter";

import type { StudentGrade } from "./grades-client";

export default async function GradesPage({ searchParams }: { searchParams: Promise<{ round?: string }> }) {
  const resolvedParams = await searchParams;
  const session = await getRequiredSession();
  const isAdmin = ['admin', 'system_admin'].includes(session.user.role);
  
  let students: StudentGrade[] = [];
  
  const sheetId = process.env.MAIN_SPREADSHEET_ID;
  let tabs: string[] = [];

  // Fetch rounds from Google Sheet tabs (same logic as /classroom)
  if (sheetId) {
    try {
      const allTabs = await getMainSheetTabs();
      const excludedTabs = ['SystemUsers', 'Form Responses 1', 'Form_Responses_1', 'Form _Responses_1'];
      tabs = allTabs.filter(tab => !excludedTabs.includes(tab));

      // RBAC: non-admin roles only see their assigned rounds
      if (session.user.role === "instructor" || session.user.role === "coordinator") {
        if (session.user.assignedRounds && session.user.assignedRounds.length > 0) {
          tabs = tabs.filter(tab => session.user.assignedRounds!.includes(tab));
        } else {
          tabs = [];
        }
      }
    } catch (error) {
      console.error("Failed to fetch rounds:", error);
    }
  }

  // Determine selected round
  const isStaff = session.user.role === "instructor" || session.user.role === "coordinator";
  const staffHasRounds = session.user.assignedRounds && session.user.assignedRounds.length > 0;

  const selectedRound = (isStaff && staffHasRounds)
    ? (resolvedParams.round && session.user.assignedRounds!.includes(resolvedParams.round) ? resolvedParams.round : session.user.assignedRounds![0])
    : (resolvedParams.round || tabs[0] || "");

  // Fetch round data and compute grades
  if (sheetId && selectedRound) {
    try {
      const rows = await readCourseSheet(sheetId, `'${selectedRound}'!A:Z`);

      if (rows.length > 1) {
        const headers = rows[0].map((h: string) => h.toLowerCase().trim());

        // Find column indexes dynamically
        const nameIdx = headers.findIndex(h => h.includes("name"));
        const phoneIdx = headers.findIndex(h => h.includes("phone"));

        const dayColumns = headers
          .map((h, i) => (h.startsWith("day ") || h.includes("attendance day")) ? i : -1)
          .filter(i => i !== -1);
        const taskColumns = headers
          .map((h, i) => (h.startsWith("task ") || (h.includes("task") && /\d/.test(h))) ? i : -1)
          .filter(i => i !== -1);

        const bonusIdx = headers.findIndex(h => h.includes("bonus"));
        const projectIdx = headers.findIndex(h => h.includes("project"));
        const examIdx = headers.findIndex(h => h.includes("exam"));

        students = rows.slice(1)
          .filter(row => {
            const name = (row[nameIdx] || "").trim().toLowerCase();
            return name && !name.includes("name") && !name.includes("الاسم");
          })
          .map((row, index) => {
            const name = row[nameIdx] || "Unknown";
            const phone = (row[phoneIdx] || "").trim();

            let presentDays = 0;
            let absentCount = 0;
            dayColumns.forEach(idx => {
              const val = (row[idx] || "").trim().toLowerCase();
              if (val === "attended" || val === "present") presentDays++;
              if (val === "absent") absentCount++;
            });

            let taskSum = 0;
            let missedTasksCount = 0;
            taskColumns.forEach(idx => {
              const rawVal = row[idx];
              if (!rawVal || rawVal.trim() === "" || rawVal === "0") missedTasksCount++;
              const val = parseFloat(rawVal);
              if (!isNaN(val)) taskSum += val;
            });

            const bonus = bonusIdx !== -1 ? parseFloat(row[bonusIdx] || "0") || 0 : 0;
            const projectGrade = projectIdx !== -1 ? parseFloat(row[projectIdx] || "0") || 0 : 0;
            const examGrade = examIdx !== -1 ? parseFloat(row[examIdx] || "0") || 0 : 0;

            const totalScore = (bonus * 2) + (presentDays * 10) + projectGrade + examGrade + taskSum;
            const isDisqualified = absentCount >= 2 || missedTasksCount >= 3;

            return {
              id: `student-${index + 2}`,
              rowNumber: index + 2,
              name,
              phone,
              course: selectedRound,
              projectGrade,
              examGrade,
              bonus,
              presentDays,
              taskSum,
              totalScore,
              isDisqualified,
            };
          });
      }
    } catch (error) {
      console.error("Failed to fetch grades for round:", error);
    }
  }

  return (
    <DashboardShell role={session.user.role} name={session.user.name} title="Final Grades & Sync">
      <div className="mb-6 flex flex-col md:flex-row md:items-center justify-between gap-4 rounded-xl border border-green-900/50 bg-green-900/20 px-4 py-3 text-sm text-green-200">
        <p>Project Grades have been merged automatically. The final score is calculated on the server.</p>
        <ClassroomFilter rounds={tabs} selectedRound={selectedRound} />
      </div>
      <GradesClient initialStudents={students} isAdmin={isAdmin} selectedCourse={selectedRound} />
    </DashboardShell>
  );
}
