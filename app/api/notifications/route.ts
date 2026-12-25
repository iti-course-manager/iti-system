import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { getUnreadNotificationCount, listNotificationsForUser } from "@/lib/notificationFeedStore";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) return NextResponse.json({ items: [], unread: 0 }, { status: 401 });
  const [items, unread] = await Promise.all([
    listNotificationsForUser(session.user.email, 20),
    getUnreadNotificationCount(session.user.email),
  ]);
  return NextResponse.json({ items, unread }, { headers: { "Cache-Control": "no-store" } });
}
