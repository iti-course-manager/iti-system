import { AlertTriangle, CalendarCheck, ClipboardList, Users } from "lucide-react";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { StatCard } from "@/components/ui/stat-card";
import { getRequiredSession } from "@/lib/session";
import { MOCK_CLASSROOM, MOCK_COURSE_TITLE } from "@/lib/mock/data";
import { todayISODate } from "@/lib/engine/scoring";

export default async function CoordinatorDashboardPage() {
  const session = await getRequiredSession();
  const today = todayISODate();
  const markedToday = MOCK_CLASSROOM.filter((student) => student.attendance[today]).length;

  return (
    <DashboardShell role={session.user.role} name={session.user.name} title="Coordinator Dashboard">
      <p className="mb-6 text-sm text-slate-600">
        You can record attendance for <strong>{today}</strong> and enter grades for all tasks.
        System settings are locked.
      </p>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Assigned course" value={MOCK_COURSE_TITLE} icon={ClipboardList} />
        <StatCard label="Students" value={MOCK_CLASSROOM.length} icon={Users} />
        <StatCard label="Attendance today" value={`${markedToday}/${MOCK_CLASSROOM.length}`} icon={CalendarCheck} />
        <StatCard
          label="Flagged"
          value={MOCK_CLASSROOM.filter((s) => s.status === "Disqualified").length}
          icon={AlertTriangle}
        />
      </div>
    </DashboardShell>
  );
}
