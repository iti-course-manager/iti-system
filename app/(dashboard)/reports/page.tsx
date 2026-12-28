import { redirect } from "next/navigation";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getRequiredSession } from "@/lib/session";
import { loadReportApplications } from "@/lib/studentReportsStore";
import { ReportsClient } from "./reports-client";
import { homePathForRole } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";

export default async function ReportsPage() {
  const session = await getRequiredSession();
  const role = session.user.role;
  const isAdmin = ["admin", "system_admin"].includes(role);
  const canView =
    isAdmin ||
    hasPermission(session.user, "view_reports") ||
    hasPermission(session.user, "export_reports_scoped");
  if (!canView) {
    redirect(homePathForRole(role));
  }

  let applications: Awaited<ReturnType<typeof loadReportApplications>> = [];
  let loadError = false;
  try {
    applications = await loadReportApplications();
  } catch {
    loadError = true;
  }

  // Instructors/coordinators (and any non-admin report viewer) see only their
  // assigned rounds. Admins keep full visibility.
  if (!isAdmin) {
    const assigned = new Set(
      (session.user.assignedRounds || []).map((r) => String(r).trim().toLowerCase()).filter(Boolean),
    );
    applications = assigned.size === 0
      ? []
      : applications.filter((a) => assigned.has(String(a.round || "").trim().toLowerCase()));
  }

  const canExport = isAdmin || hasPermission(session.user, "export_reports_scoped");
  const canExportPii = isAdmin; // full NID/PII export remains admin-only

  return (
    <DashboardShell role={session.user.role} name={session.user.name} title="Reports & Analytics">
      <ReportsClient
        applications={applications}
        loadError={loadError}
        canExport={canExport}
        canExportPii={canExportPii}
      />
    </DashboardShell>
  );
}
