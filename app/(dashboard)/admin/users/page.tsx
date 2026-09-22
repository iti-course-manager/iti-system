import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getRequiredSession } from "@/lib/session";
import { redirect } from "next/navigation";
import { UsersClient } from "./users-client";
import { getSystemUsers } from "@/lib/users";

export default async function AdminUsersPage() {
  const session = await getRequiredSession();
  
  if (!['admin', 'system_admin'].includes(session.user.role)) {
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

      <UsersClient initialUsers={users} availableRounds={rounds} currentUserRole={session.user.role} />
    </DashboardShell>
  );
}
