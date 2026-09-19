import { DashboardShell } from "@/components/layout/dashboard-shell";
import { AttendanceTable } from "@/components/classroom/attendance-table";
import { getRequiredSession } from "@/lib/session";
import { MOCK_CLASSROOM, MOCK_COURSE_DAYS, MOCK_COURSE_TITLE } from "@/lib/mock/data";

export default async function CoursesPage() {
  const session = await getRequiredSession();

  return (
    <DashboardShell role={session.user.role} name={session.user.name} title="Courses">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-navy">{MOCK_COURSE_TITLE}</h2>
          <p className="text-sm text-slate-500">Add or remove course days from Settings after Sheets write is wired.</p>
        </div>
        <button type="button" className="rounded-lg bg-navy px-4 py-2 text-sm font-medium text-white">
          Add course day
        </button>
      </div>
      <AttendanceTable
        students={MOCK_CLASSROOM}
        days={MOCK_COURSE_DAYS}
        taskCount={4}
        role="admin"
      />
    </DashboardShell>
  );
}
