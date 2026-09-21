import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getRequiredSession } from "@/lib/session";
import { redirect } from "next/navigation";
import { UsersClient } from "./users-client";
import { getSystemUsers } from "@/lib/users";

export default async function AdminUsersPage() {
  const session = await getRequiredSession();
  
  if (session.user.role !== "admin") {
    redirect("/coordinator");
  }

  const users = await getSystemUsers();

  return (
    <DashboardShell role={session.user.role} name={session.user.name} title="User Management">
      <div className="mb-6 rounded-xl border border-blue-900/50 bg-blue-900/20 px-4 py-3 text-sm text-blue-200">
        Manage ITI System users. Admins have full access. Coordinators have limited access.
      </div>
      <UsersClient initialUsers={users} />
    </DashboardShell>
  );
}
