import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getRequiredSession } from "@/lib/session";
import { readMainRegistrationSheet } from "@/lib/googleSheets";
import { ClassroomTable } from "./classroom-table";
import { ClassroomFilter } from "./classroom-filter";
import { normalizeCourseName } from "@/lib/normalizeCourse";

export default async function ClassroomPage({ searchParams }: { searchParams: { course?: string } }) {
  const session = await getRequiredSession();
  
  const sheetId = process.env.MAIN_SPREADSHEET_ID;
  let rows: string[][] = [];
  
  if (sheetId) {
    try {
      rows = await readMainRegistrationSheet(sheetId);
    } catch (error) {
      console.error("Failed to fetch classroom data:", error);
    }
  }

  const validRows = rows.map(r => ({
    originalRow: r,
    normalizedCourse: normalizeCourseName(r[9] || "")
  })).filter(r => r.normalizedCourse !== null);

  const uniqueCourses = Array.from(new Set(validRows.map(r => r.normalizedCourse as string)));
  const selectedCourse = searchParams.course || uniqueCourses[0] || "";

  const filteredRows = selectedCourse 
    ? validRows.filter(r => r.normalizedCourse === selectedCourse).map(r => r.originalRow) 
    : [];

  // Generate dynamic columns matching typical Admin Settings
  const attendanceDays = Array.from({ length: 5 }, (_, i) => `day ${i + 1}`);
  const taskNames = Array.from({ length: 3 }, (_, i) => `task ${i + 1}`);

  const students = filteredRows.map((row, index) => {
    return {
      id: `student-${index}`,
      rowNumber: index + 2, 
      name: row[3] || row[2] || "Unknown",
      phone: row[5] || "Unknown",
      attendance: {}, 
      tasks: {},
      projectGrade: "",
      quizGrade: "",
      bonusPoints: "",
    };
  });

  return (
    <DashboardShell role={session.user.role} name={session.user.name} title="Classroom Management">
      <div className="mb-6 flex flex-col md:flex-row md:items-center justify-between gap-4 rounded-xl border border-blue-900/50 bg-blue-900/20 px-4 py-3 text-sm text-blue-200">
        <p>Manage daily attendance and task grades. Disqualification rules apply immediately upon data entry.</p>
        <ClassroomFilter courses={uniqueCourses} selectedCourse={selectedCourse} />
      </div>
      <ClassroomTable initialStudents={students} attendanceDays={attendanceDays} taskNames={taskNames} selectedCourse={selectedCourse} />
    </DashboardShell>
  );
}
