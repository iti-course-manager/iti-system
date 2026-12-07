import { redirect } from "next/navigation";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getRequiredSession } from "@/lib/session";
import { loadReportApplications } from "@/lib/studentReportsStore";
import { ReportsClient } from "./reports-client";

export default async function ReportsPage() {
  const session = await getRequiredSession();
  const isAdmin = ["admin", "system_admin"].includes(session.user.role);
  if (!isAdmin) {
    const { homePathForRole } = await import("@/lib/auth");
    redirect(homePathForRole(session.user.role));
  }

  let applications: Awaited<ReturnType<typeof loadReportApplications>> = [];
  let loadError = false;
  try { applications = await loadReportApplications(); } catch { loadError = true; }

  return (
    <DashboardShell role={session.user.role} name={session.user.name} title="Reports & Analytics">
      <ReportsClient applications={applications} loadError={loadError} />
    </DashboardShell>
  );
}
