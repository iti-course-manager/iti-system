import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getRequiredSession } from "@/lib/session";
import { redirect } from "next/navigation";
import { UsersClient } from "./users-client";
import { getSystemUsers } from "@/lib/users";

export default async function AdminUsersPage() {
  const session = await getRequiredSession();
  
  if (session.user.role !== "admin" && session.user.role !== "system_admin") {
    const { homePathForRole } = await import("@/lib/auth");
    redirect(homePathForRole(session.user.role));
  }

  const users = await getSystemUsers();
  const { getMainSheetTabs } = await import("@/lib/googleSheets");
  const allTabs = await getMainSheetTabs();
  const excludedTabs = ['SystemUsers', 'Form Responses 1', 'Form_Responses_1', 'Form _Responses_1'];
  const rounds = allTabs.filter(tab => !excludedTabs.includes(tab));

  return (
    <DashboardShell role={session.user.role} name={session.user.name} title="User Management">
      <div className="mb-6 rounded-xl border border-blue-900/50 bg-blue-900/20 px-4 py-3 text-sm text-blue-200">
        Manage ITI System users. Admins have full access. Coordinators have limited access. Instructors only manage their assigned rounds.
      </div>
      <UsersClient initialUsers={users} availableRounds={rounds} currentUserRole={session.user.role} />
    </DashboardShell>
  );
}
