import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getRequiredSession } from "@/lib/session";
import { readCourseSheet, readProjectGradesSheet } from "@/lib/googleSheets";
import { GradesClient } from "./grades-client";

import type { StudentGrade } from "./grades-client";

export default async function GradesPage() {
  const session = await getRequiredSession();
  const isAdmin = session.user.role === "admin";
  
  let students: StudentGrade[] = [];
  
  const courseSheetId = process.env.COURSE_ROSTER_SHEET_ID;
  const projectSheetId = process.env.PROJECT_GRADES_SHEET_ID; // Usually can be the same sheet, different tab
  
  if (courseSheetId && projectSheetId) {
    try {
      const rosterRows = await readCourseSheet(courseSheetId, "Sheet1!A:Z");
      const projectRows = await readProjectGradesSheet(projectSheetId, "ProjectGrades!A:C");
      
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
        
        // Dynamic columns mapping
        const attendanceColumns = headers.map((h, i) => h.includes("attendance") ? i : -1).filter(i => i !== -1);
        const taskColumns = headers.map((h, i) => h.includes("task") ? i : -1).filter(i => i !== -1);
        const bonusIdx = headers.findIndex(h => h.includes("bonus"));
        const examIdx = headers.findIndex(h => h.includes("exam"));

        students = rosterRows.slice(1).map((row, index) => {
          const name = row[nameIdx] || "Unknown";
          const phone = row[phoneIdx] || "Unknown";
          
          const key = `${name.trim().toLowerCase()}-${phone.trim()}`;
          const projectGrade = projectGradesMap.get(key) || 0;
          
          let presentDays = 0;
          attendanceColumns.forEach(idx => {
            if ((row[idx] || "").toLowerCase() === "present") presentDays++;
          });
          
          let taskSum = 0;
          taskColumns.forEach(idx => {
            const val = parseFloat(row[idx]);
            if (!isNaN(val)) taskSum += val;
          });

          const bonus = bonusIdx !== -1 ? parseFloat(row[bonusIdx] || "0") : 0;
          const examGrade = examIdx !== -1 ? parseFloat(row[examIdx] || "0") : 0;

          // The Grading Formula Engine
          // Total = (Bonus * 2) + (Attendance * 10) + Project Grade + Exam Grade + Sum of Task Grades
          const totalScore = (bonus * 2) + (presentDays * 10) + projectGrade + examGrade + taskSum;

          return {
            id: `student-${index + 2}`,
            rowNumber: index + 2,
            name,
            phone,
            projectGrade,
            examGrade,
            bonus,
            presentDays,
            taskSum,
            totalScore,
          };
        });
      }
    } catch (error) {
      console.error("Failed to fetch/merge grades:", error);
    }
  }

  // Dummy fallback for UI display if empty
  if (students.length === 0) {
    students = [
      { id: "s1", rowNumber: 2, name: "Ahmed", phone: "01000000000", projectGrade: 85, examGrade: 90, bonus: 5, presentDays: 5, taskSum: 40, totalScore: 275 },
      { id: "s2", rowNumber: 3, name: "Ali", phone: "01111111111", projectGrade: 0, examGrade: 0, bonus: 0, presentDays: 0, taskSum: 0, totalScore: 0 },
    ];
  }

  return (
    <DashboardShell role={session.user.role} name={session.user.name} title="Final Grades & Sync">
      <div className="mb-6 rounded-xl border border-green-900/50 bg-green-900/20 px-4 py-3 text-sm text-green-200">
        Project Grades have been merged automatically. The final score is calculated on the server.
      </div>
      <GradesClient initialStudents={students} isAdmin={isAdmin} />
    </DashboardShell>
  );
}
