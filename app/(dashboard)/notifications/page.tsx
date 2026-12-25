import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { redirect } from "next/navigation";
import { listNotificationsForUser } from "@/lib/notificationFeedStore";
import NotificationsClient from "./notifications-client";

export default async function NotificationsPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) redirect("/login");
  const items = await listNotificationsForUser(session.user.email, 80);
  return <NotificationsClient initialItems={items} />;
}
