import { AlertTriangle, GraduationCap, Settings, Users } from "lucide-react";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { StatCard } from "@/components/ui/stat-card";
import { getRequiredSession } from "@/lib/session";
import { MOCK_CLASSROOM, MOCK_REGISTRATION } from "@/lib/mock/data";
import { isSheetsConfigured } from "@/lib/google/client";

export default async function AdminDashboardPage() {
  const session = await getRequiredSession();
  const disqualified = MOCK_CLASSROOM.filter((student) => student.status === "Disqualified").length;

  return (
    <DashboardShell role={session.user.role} name={session.user.name} title="Admin Dashboard">
      <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
        {isSheetsConfigured()
          ? "Google Sheets credentials detected. Live registration data will load on the Filtration page."
          : "Google Sheets is not configured yet. Dashboards currently render dummy data. Add credentials in .env.local."}
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Registered students" value={MOCK_REGISTRATION.length} icon={Users} />
        <StatCard label="Active courses" value={1} hint="FS-Web Round 45" icon={GraduationCap} />
        <StatCard label="Disqualified" value={disqualified} hint="Absent ≥ 2 or missed tasks ≥ 2" icon={AlertTriangle} />
        <StatCard label="Configurable rules" value="Live" hint="Attendance, bonus, task count" icon={Settings} />
      </div>
      <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-6">
        <h2 className="text-base font-semibold text-navy">Scoring engine</h2>
        <p className="mt-2 text-sm text-slate-600">
          Total Score = (Bonus Points × 2) + (Attendance Days × 10) + Project Grade + Exam Grade + Σ(Task Grades)
        </p>
        <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-slate-600">
          <li>Attendance states: Attended, Absent, Excused (Sick/Emergency).</li>
          <li>Excused days do not count as absences or attendance points.</li>
          <li>Rule 1: Absent ≥ 2 days flags the student as Disqualified.</li>
          <li>Rule 2: Missed tasks ≥ 2 flags the student as Disqualified.</li>
        </ul>
      </section>
    </DashboardShell>
  );
}
