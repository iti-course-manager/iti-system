import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getRequiredSession } from "@/lib/session";
import { readCourseSheet, getMainSheetTabs } from "@/lib/googleSheets";
import { ClassroomTable } from "./classroom-table";
import { ClassroomFilter } from "./classroom-filter";
import { normalizeCourseName } from "@/lib/normalizeCourse";

export default async function ClassroomPage({ searchParams }: { searchParams: Promise<{ round?: string }> }) {
  const session = await getRequiredSession();
  
  const sheetId = process.env.MAIN_SPREADSHEET_ID;
  let tabs: string[] = [];
  let rows: string[][] = [];
  
  if (sheetId) {
    try {
      const allTabs = await getMainSheetTabs();
      const excludedTabs = ['SystemUsers', 'Form Responses 1', 'Form_Responses_1', 'Form _Responses_1'];
      tabs = allTabs.filter(tab => !excludedTabs.includes(tab));
    } catch (error) {
      console.error("Failed to fetch rounds:", error);
    }
  }

  const resolvedParams = await searchParams;
  const selectedRound = resolvedParams.round || tabs[0] || "";

  if (sheetId && selectedRound) {
    try {
      // Data in round tab doesn't have headers if appended directly by allocator, 
      // but let's just fetch everything A:Z.
      rows = await readCourseSheet(sheetId, `'${selectedRound}'!A:Z`);
    } catch (error) {
      console.error("Failed to fetch students for round:", error);
    }
  }

  // Generate dynamic columns matching typical Admin Settings
  const attendanceDays = Array.from({ length: 5 }, (_, i) => `day ${i + 1}`);
  const taskNames = Array.from({ length: 3 }, (_, i) => `task ${i + 1}`);

  const students = rows.map((row, index) => {
    return {
      id: `student-${index}`,
      rowNumber: index + 1, 
      name: row[3] || row[2] || "Unknown",
      phone: row[5] || "Unknown",
      attendance: {
        "day 1": row[14] || "",
        "day 2": row[15] || "",
        "day 3": row[16] || "",
        "day 4": row[17] || "",
        "day 5": row[18] || "",
      }, 
      tasks: {
        "task 1": row[19] || "",
        "task 2": row[20] || "",
        "task 3": row[21] || "",
      },
      projectGrade: row[22] || "",
      quizGrade: row[23] || "",
      bonusPoints: row[24] || "",
    };
  }).filter(s => s.name !== "Name (English)" && !s.name.includes("الاسم"));

  // Extract the original course name heuristically to pass to ClassroomTable for auto-pass logic
  // Assume if the round name includes "Python", it might trigger it, or we rely on the first student's course.
  // The prompt asks for Python Level 1 auto-pass. The allocator pushes normalized course names.
  const inferredCourse = students.length > 0 ? normalizeCourseName(rows[1]?.[9] || "") : "";

  return (
    <DashboardShell role={session.user.role} name={session.user.name} title="Classroom Management">
      <div className="mb-6 flex flex-col md:flex-row md:items-center justify-between gap-4 rounded-xl border border-blue-900/50 bg-blue-900/20 px-4 py-3 text-sm text-blue-200">
        <p>Manage daily attendance and task grades. Disqualification rules apply immediately upon data entry.</p>
        <ClassroomFilter rounds={tabs} selectedRound={selectedRound} />
      </div>
      <ClassroomTable initialStudents={students} attendanceDays={attendanceDays} taskNames={taskNames} selectedCourse={inferredCourse || undefined} selectedRound={selectedRound} />
    </DashboardShell>
  );
}
