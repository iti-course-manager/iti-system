import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getRequiredSession } from "@/lib/session";
import { readCourseSheet } from "@/lib/googleSheets";
import { ClassroomTable } from "./classroom-table";

export default async function ClassroomPage() {
  const session = await getRequiredSession();
  
  let students: { id: string; rowNumber: number; name: string; phone: string; attendance: Record<string, string>; tasks: Record<string, string>; }[] = [];
  const sheetId = process.env.COURSE_ROSTER_SHEET_ID;
  
  if (sheetId) {
    try {
      // Assuming a default sheet name of "CourseData" or reading a specific range.
      // We will read from A to Z to capture all headers (Attendance, Tasks).
      const rows = await readCourseSheet(sheetId, "Sheet1!A:Z");
      
      if (rows.length > 1) {
        const headers = rows[0].map((h: string) => h.toLowerCase().trim());
        const nameIdx = headers.findIndex(h => h.includes("name"));
        const phoneIdx = headers.findIndex(h => h.includes("phone"));
        
        // Find all Attendance columns
        const attendanceColumns = headers
          .map((h, i) => (h.includes("attendance") ? { name: h, index: i } : null))
          .filter(Boolean) as { name: string; index: number }[];
          
        // Find all Task columns
        const taskColumns = headers
          .map((h, i) => (h.includes("task") ? { name: h, index: i } : null))
          .filter(Boolean) as { name: string; index: number }[];

        students = rows.slice(1).map((row, index) => {
          // Parse attendance and tasks
          const attendance: Record<string, string> = {};
          attendanceColumns.forEach(col => {
            attendance[col.name] = row[col.index] || "";
          });

          const tasks: Record<string, string> = {};
          taskColumns.forEach(col => {
            tasks[col.name] = row[col.index] || "";
          });

          return {
            id: `student-${index + 2}`, // +2 because row 1 is header, row 2 is index 0
            rowNumber: index + 2, // Physical row in Google Sheet
            name: row[nameIdx] || "Unknown",
            phone: row[phoneIdx] || "Unknown",
            attendance,
            tasks,
          };
        });
      }
    } catch (error) {
      console.error("Failed to fetch classroom data:", error);
    }
  }

  // Generate some dummy columns if the sheet is empty or lacks them, just for the UI showcase
  const attendanceDays = ["attendance day 1", "attendance day 2"];
  const taskNames = ["task 1", "task 2", "task 3"];

  if (students.length === 0) {
    // Inject dummy data for UI testing if empty
    students = [
      { id: "s1", rowNumber: 2, name: "Ahmed", phone: "01000000000", attendance: { "attendance day 1": "Present", "attendance day 2": "Absent" }, tasks: { "task 1": "10", "task 2": "0" } },
      { id: "s2", rowNumber: 3, name: "Ali", phone: "01111111111", attendance: { "attendance day 1": "Absent", "attendance day 2": "Absent" }, tasks: { "task 1": "10", "task 2": "10" } },
      { id: "s3", rowNumber: 4, name: "Mona", phone: "01222222222", attendance: { "attendance day 1": "Present", "attendance day 2": "Present" }, tasks: { "task 1": "0", "task 2": "0", "task 3": "0" } },
    ];
  }

  return (
    <DashboardShell role={session.user.role} name={session.user.name} title="Classroom Management">
      <div className="mb-6 rounded-xl border border-blue-900/50 bg-blue-900/20 px-4 py-3 text-sm text-blue-200">
        Manage daily attendance and task grades. Disqualification rules apply immediately upon data entry.
      </div>
      <ClassroomTable initialStudents={students} attendanceDays={attendanceDays} taskNames={taskNames} />
    </DashboardShell>
  );
}
