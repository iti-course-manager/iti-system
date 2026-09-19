import { DashboardShell } from "@/components/layout/dashboard-shell";
import { StudentFilterTable } from "@/components/filtration/student-filter-table";
import { getRequiredSession } from "@/lib/session";
import { MOCK_REGISTRATION } from "@/lib/mock/data";
import { isSheetsConfigured } from "@/lib/google/client";
import { getRegistrationStudents } from "@/lib/google/sheets";

export default async function FiltrationPage() {
  const session = await getRequiredSession();
  let students = MOCK_REGISTRATION;
  if (isSheetsConfigured()) {
    try {
      students = await getRegistrationStudents();
    } catch {
      students = MOCK_REGISTRATION;
    }
  }

  return (
    <DashboardShell role={session.user.role} name={session.user.name} title="Filtration & Interviews">
      <p className="mb-6 max-w-3xl text-sm text-slate-600">
        Pull students from the main registration sheet, filter by round or course, record Pass/Fail interviews,
        then push accepted students into a new course sheet.
      </p>
      <StudentFilterTable students={students} />
    </DashboardShell>
  );
}
