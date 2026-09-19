import { DashboardShell } from "@/components/layout/dashboard-shell";
import { AttendanceTable } from "@/components/classroom/attendance-table";
import { getRequiredSession } from "@/lib/session";
import { MOCK_CLASSROOM, MOCK_COURSE_DAYS, MOCK_COURSE_TITLE } from "@/lib/mock/data";
import { todayISODate } from "@/lib/engine/scoring";

export default async function ClassroomPage() {
  const session = await getRequiredSession();

  return (
    <DashboardShell role={session.user.role} name={session.user.name} title="Classroom">
      <div className="mb-4">
        <h2 className="text-base font-semibold text-navy">{MOCK_COURSE_TITLE}</h2>
        <p className="text-sm text-slate-500">
          Attendance inputs for previous days are locked. Today is {todayISODate()}. Task grades remain editable.
        </p>
      </div>
      <AttendanceTable
        students={MOCK_CLASSROOM}
        days={MOCK_COURSE_DAYS}
        taskCount={4}
        role={session.user.role}
      />
    </DashboardShell>
  );
}
