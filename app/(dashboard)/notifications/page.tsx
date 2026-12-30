import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { redirect } from "next/navigation";
import { getNotificationPrefsForUser, listNotificationsForUser } from "@/lib/notificationFeedStore";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import NotificationsClient from "./notifications-client";

export default async function NotificationsPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) redirect("/login");
  const [items, prefs] = await Promise.all([
    listNotificationsForUser(session.user.email, 80),
    getNotificationPrefsForUser(session.user.email),
  ]);
  return (
    <DashboardShell role={session.user.role} name={session.user.name} title="Notifications">
      <NotificationsClient initialItems={items} initialPrefs={prefs} />
    </DashboardShell>
  );
}
