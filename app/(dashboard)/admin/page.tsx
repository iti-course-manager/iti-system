import { AlertTriangle, GraduationCap, Settings, Users } from "lucide-react";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { StatCard } from "@/components/ui/stat-card";
import { getRequiredSession } from "@/lib/session";
import { MOCK_CLASSROOM, MOCK_REGISTRATION } from "@/lib/mock/data";
import { AdminSettings } from "./admin-settings";

export default async function AdminDashboardPage() {
  const session = await getRequiredSession();
  const disqualified = MOCK_CLASSROOM.filter((student) => student.status === "Disqualified").length;

  // Server-side check for credentials to ensure Next.js evaluates this securely on the server
  const isConfigured = Boolean(
    process.env.GOOGLE_CLIENT_EMAIL && 
    process.env.GOOGLE_PRIVATE_KEY
  );

  return (
    <DashboardShell role={session.user.role} name={session.user.name} title="Admin Control Panel">
      <div className="mb-6 rounded-xl border border-amber-900/50 bg-amber-900/20 px-4 py-3 text-sm text-amber-200">
        {isConfigured
          ? "Google Sheets connected. Settings will update the headers of the active Course Roster sheet."
          : "Google Sheets is not configured yet. Add credentials in .env.local to enable sync."}
      </div>
      
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Registered students" value={MOCK_REGISTRATION.length} icon={Users} />
        <StatCard label="Active courses" value={1} hint="FS-Web Round 45" icon={GraduationCap} />
        <StatCard label="Disqualified" value={disqualified} hint="Absent ≥ 2 or missed tasks ≥ 2" icon={AlertTriangle} />
        <StatCard label="Configurable rules" value="Live" hint="Attendance, bonus, task count" icon={Settings} />
      </div>

      <AdminSettings />

      <section className="mt-8 rounded-2xl border border-slate-800 bg-slate-900 p-6">
        <h2 className="text-base font-semibold text-slate-100">Scoring Engine Reference</h2>
        <p className="mt-2 text-sm text-slate-400">
          Total Score = (Bonus Points × 2) + (Attendance Days × 10) + Project Grade + Exam Grade + Σ(Task Grades)
        </p>
        <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-slate-400">
          <li>Attendance states: Present, Absent, Excused.</li>
          <li>Rule 1: Absent ≥ 2 days automatically flags the student as Disqualified.</li>
          <li>Rule 2: Missed tasks (0 or empty) ≥ 2 automatically flags the student as Disqualified.</li>
          <li>All grading formulas calculate exclusively server-side before syncing to Google Sheets to ensure data integrity.</li>
        </ul>
      </section>
    </DashboardShell>
  );
}
