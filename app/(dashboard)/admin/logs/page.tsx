import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getRequiredSession } from "@/lib/session";
import { getRecentActivity } from "@/lib/activityLogStore";
import { listNotificationLogs } from "@/lib/notificationLogStore";
import { LogsClient } from "./logs-client";

export const metadata = {
  title: "Activity Logs | ITI Course Manager",
};

export default async function ActivityLogsPage() {
  const session = await getRequiredSession();
  const role = session.user.role;

  if (!["admin", "system_admin"].includes(role)) {
    return (
      <DashboardShell role={role} name={session.user.name} title="Activity Logs">
        <div className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-4 py-3 text-sm font-medium text-rose-300">
          Admin or system_admin access required.
        </div>
      </DashboardShell>
    );
  }

  const entries = await getRecentActivity(500).catch(() => []);
  const notificationLogs = await listNotificationLogs(50).catch(() => []);

  return (
    <DashboardShell role={role} name={session.user.name} title="Activity Logs">
      <LogsClient entries={entries} notificationLogs={notificationLogs} />
    </DashboardShell>
  );
}
