import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getRequiredSession } from "@/lib/session";
import { redirect } from "next/navigation";
import { UsersClient } from "./users-client";
import { getSystemUsers } from "@/lib/users";
import { toSafeUser } from "@/lib/userProfile";

export default async function AdminUsersPage() {
  const session = await getRequiredSession();

  if (session.user.role !== "system_admin") {
    redirect("/admin");
  }

  // Project to a hash/token-free DTO — password material never reaches the browser.
  const users = (await getSystemUsers()).map(toSafeUser);
  const { filterRoundTabs, getMainSheetTabs } = await import("@/lib/googleSheets");
  const allTabs = await getMainSheetTabs();
  const rounds = filterRoundTabs(allTabs);

  return (
    <DashboardShell role={session.user.role} name={session.user.name} title="User Management">

      <UsersClient initialUsers={users} availableRounds={rounds} currentUserRole={session.user.role} />
    </DashboardShell>
  );
}
