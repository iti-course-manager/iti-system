import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getRequiredSession } from "@/lib/session";
import { homePathForRole } from "@/lib/auth";
import { redirect } from "next/navigation";
import { SettingsClient } from "./settings-client";

export default async function AdminSettingsPage() {
  const session = await getRequiredSession();
  if (session.user.role !== "system_admin") {
    redirect(homePathForRole(session.user.role));
  }

  return (
    <DashboardShell role={session.user.role} name={session.user.name} title="Settings">
      <SettingsClient />
    </DashboardShell>
  );
}
