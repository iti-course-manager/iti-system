import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getRequiredSession } from "@/lib/session";
import { readCourseSheet, readProjectGradesSheet, readMainRegistrationSheet } from "@/lib/googleSheets";
import { GradesClient } from "./grades-client";
import { ClassroomFilter } from "../classroom/classroom-filter";
import { normalizeCourseName } from "@/lib/normalizeCourse";

import type { StudentGrade } from "./grades-client";

export default async function GradesPage({ searchParams }: { searchParams: Promise<{ round?: string }> }) {
  const resolvedParams = await searchParams;
  const session = await getRequiredSession();
  const isAdmin = session.user.role === "admin" || session.user.role === "system_admin";
  
  let students: StudentGrade[] = [];
  let uniqueCourses: string[] = [];
  
  const courseSheetId = process.env.COURSE_ROSTER_SHEET_ID;
  const projectSheetId = process.env.PROJECT_GRADES_SHEET_ID;
  const mainSheetId = process.env.MAIN_SPREADSHEET_ID;
  
  if (courseSheetId && projectSheetId && mainSheetId) {
    try {
      const rosterRows = await readCourseSheet(courseSheetId, "Sheet1!A:Z");
      const projectRows = await readProjectGradesSheet(projectSheetId, "ProjectGrades!A:C");
      const mainRows = await readMainRegistrationSheet(mainSheetId);
      
      const courseMap = new Map<string, string>();
      mainRows.forEach(row => {
        const phone = (row[5] || "").trim();
        const course = normalizeCourseName(row[9] || "");
        if (phone && course) {
          courseMap.set(phone, course);
        }
      });
      
      uniqueCourses = Array.from(new Set(Array.from(courseMap.values())));
      
      const projectGradesMap = new Map<string, number>();
      if (projectRows.length > 1) {
        const pHeaders = projectRows[0].map(h => h.toLowerCase().trim());
        const pNameIdx = pHeaders.findIndex(h => h.includes("name"));
        const pPhoneIdx = pHeaders.findIndex(h => h.includes("phone"));
        const pGradeIdx = pHeaders.findIndex(h => h.includes("grade") || h.includes("project"));
        
        projectRows.slice(1).forEach(row => {
          const name = (row[pNameIdx] || "").trim().toLowerCase();
          const phone = (row[pPhoneIdx] || "").trim();
          const grade = parseFloat(row[pGradeIdx] || "0");
          if (name && phone) {
            projectGradesMap.set(`${name}-${phone}`, isNaN(grade) ? 0 : grade);
          }
        });
      }

      if (rosterRows.length > 1) {
        const headers = rosterRows[0].map((h: string) => h.toLowerCase().trim());
        const nameIdx = headers.findIndex(h => h.includes("name"));
        const phoneIdx = headers.findIndex(h => h.includes("phone"));
        
        const attendanceColumns = headers.map((h, i) => h.includes("attendance") ? i : -1).filter(i => i !== -1);
        const taskColumns = headers.map((h, i) => h.includes("task") ? i : -1).filter(i => i !== -1);
        const bonusIdx = headers.findIndex(h => h.includes("bonus"));
        const examIdx = headers.findIndex(h => h.includes("exam"));

        students = rosterRows.slice(1).map((row, index) => {
          const name = row[nameIdx] || "Unknown";
          const phone = (row[phoneIdx] || "").trim();
          
          const key = `${name.trim().toLowerCase()}-${phone}`;
          const projectGrade = projectGradesMap.get(key) || 0;
          const course = courseMap.get(phone) || "Unknown";
          
          let presentDays = 0;
          let absentCount = 0;
          attendanceColumns.forEach(idx => {
            const val = (row[idx] || "").toLowerCase();
            if (val === "present") presentDays++;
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

          const bonus = bonusIdx !== -1 ? parseFloat(row[bonusIdx] || "0") : 0;
          const examGrade = examIdx !== -1 ? parseFloat(row[examIdx] || "0") : 0;

          const totalScore = (bonus * 2) + (presentDays * 10) + projectGrade + examGrade + taskSum;
          const isDisqualified = absentCount >= 2 || missedTasksCount >= 2;

          return {
            id: `student-${index + 2}`,
            rowNumber: index + 2,
            name,
            phone,
            course,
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
      console.error("Failed to fetch/merge grades:", error);
    }
  }

  const selectedRound = resolvedParams.round || uniqueCourses[0] || "";
  const filteredStudents = selectedRound 
    ? students.filter(s => s.course === selectedRound)
    : [];

  return (
    <DashboardShell role={session.user.role} name={session.user.name} title="Final Grades & Sync">
      <div className="mb-6 flex flex-col md:flex-row md:items-center justify-between gap-4 rounded-xl border border-green-900/50 bg-green-900/20 px-4 py-3 text-sm text-green-200">
        <p>Project Grades have been merged automatically. The final score is calculated on the server.</p>
        <ClassroomFilter rounds={uniqueCourses} selectedRound={selectedRound} />
      </div>
      <GradesClient initialStudents={filteredStudents} isAdmin={isAdmin} selectedCourse={selectedRound} />
    </DashboardShell>
  );
}
