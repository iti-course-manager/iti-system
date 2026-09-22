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

  const resolvedParams = await searchParams;
  const isStaff = session.user.role === "instructor" || session.user.role === "coordinator";
  const staffHasRounds = session.user.assignedRounds && session.user.assignedRounds.length > 0;
  
  const selectedRound = (isStaff && staffHasRounds)
    ? (resolvedParams.round && session.user.assignedRounds!.includes(resolvedParams.round) ? resolvedParams.round : session.user.assignedRounds![0])
    : (resolvedParams.round || tabs[0] || "");

  if (sheetId && selectedRound) {
    try {
      // Data in round tab doesn't have headers if appended directly by allocator, 
      // but let's just fetch everything A:Z.
      rows = await readCourseSheet(sheetId, `'${selectedRound}'!A:Z`);
    } catch (error) {
      console.error("Failed to fetch students for round:", error);
    }
  }

  // Dynamic Columns parsing
  let startColIndex = 14; // Default fallback (Column O)
  let attendanceDays: string[] = [];
  let taskNames: string[] = [];
  
  if (rows.length > 0) {
    const headers = rows[0].map(h => String(h).toLowerCase().trim());
    const firstDayIdx = headers.findIndex(h => h.includes("day 1") || h.includes("attendance day"));
    if (firstDayIdx !== -1) {
      startColIndex = firstDayIdx;
    }
    
    attendanceDays = headers
      .filter(h => h.includes("day ") || h.includes("attendance day"))
      .map(h => h.replace("attendance", "").trim());
    taskNames = headers
      .filter(h => h.includes("task ") || (h.includes("task") && /\d/.test(h)));
  }

  // Fallbacks if headers are totally missing
  if (attendanceDays.length === 0) attendanceDays = Array.from({ length: 5 }, (_, i) => `day ${i + 1}`);
  if (taskNames.length === 0) taskNames = Array.from({ length: 3 }, (_, i) => `task ${i + 1}`);

  const students = rows.map((row, index) => {
    const attendance: Record<string, string> = {};
    attendanceDays.forEach((day, i) => {
      attendance[day] = row[startColIndex + i] || "";
    });

    const tasks: Record<string, string> = {};
    taskNames.forEach((task, i) => {
      tasks[task] = row[startColIndex + attendanceDays.length + i] || "";
    });

    const projectIdx = startColIndex + attendanceDays.length + taskNames.length;

    return {
      id: `student-${index}`,
      rowNumber: index + 1, 
      name: row[3] || row[2] || "Unknown",
      phone: row[5] || "Unknown",
      attendance, 
      tasks,
      projectGrade: row[projectIdx] || "",
      quizGrade: row[projectIdx + 1] || "",
      bonusPoints: row[projectIdx + 2] || "",
    };
  }).filter(s => s.name !== "Name (English)" && !s.name.includes("الاسم") && !s.name.toLowerCase().includes("name"));

  // Extract the original course name heuristically to pass to ClassroomTable for auto-pass logic
  // Assume if the round name includes "Python", it might trigger it, or we rely on the first student's course.
  // The prompt asks for Python Level 1 auto-pass. The allocator pushes normalized course names.
  const inferredCourse = students.length > 0 ? normalizeCourseName(rows[1]?.[9] || "") : "";

  let staffList: { email: string; name: string; isAssigned: boolean }[] = [];
  if (session.user.role === "admin" || session.user.role === "system_admin") {
    const { getSystemUsers } = await import("@/lib/users");
    const allUsers = await getSystemUsers();
    staffList = allUsers
      .filter(u => u.role === "instructor" || u.role === "coordinator")
      .map(u => ({
        email: u.email,
        name: u.email.split('@')[0],
        isAssigned: u.assignedRounds?.includes(selectedRound) || false
      }));
  }

  return (
    <DashboardShell role={session.user.role} name={session.user.name} title="Classroom Management">
      <div className="mb-6 flex flex-col md:flex-row md:items-center justify-between gap-4 rounded-xl border border-blue-900/50 bg-blue-900/20 px-4 py-3 text-sm text-blue-200">
        <p>Manage daily attendance and task grades. Disqualification rules apply immediately upon data entry.</p>
        <ClassroomFilter rounds={tabs} selectedRound={selectedRound} />
      </div>
      <ClassroomTable 
        initialStudents={students} 
        attendanceDays={attendanceDays} 
        taskNames={taskNames} 
        selectedCourse={inferredCourse || undefined} 
        selectedRound={selectedRound} 
        startColIndex={startColIndex}
        canManageStructure={session.user.role === "admin" || session.user.role === "system_admin" || (session.user.role === "instructor" && !!session.user.assignedRounds?.includes(selectedRound))}
        isAdmin={session.user.role === "admin" || session.user.role === "system_admin"}
        staffList={staffList}
      />
    </DashboardShell>
  );
}
