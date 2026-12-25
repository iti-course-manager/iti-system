import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { getUnreadAnnouncementCount } from "@/lib/announcementStore";
import { getUnreadChatCount } from "@/lib/chatStore";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email || !session.user.role) {
    const accept = request.headers.get("accept") || "";
    const payload = { announcements: 0, chat: 0, notifications: 0, error: "Unauthorized" };
    if (accept.includes("text/html") && !accept.includes("application/json")) {
      return new Response(
        `<!doctype html><meta charset="utf-8"><title>Unread counts</title><body style="font-family:system-ui;padding:24px;background:#111;color:#eee"><h3>/api/unread-counts</h3><p style="color:#aaa">Unauthorized. Sign in to view unread counts.</p><pre>${JSON.stringify(payload, null, 2)}</pre></body>`,
        { status: 401, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } },
      );
    }
    return NextResponse.json({ announcements: 0, chat: 0, notifications: 0 }, { status: 401 });
  }
  const user = { email: session.user.email, role: session.user.role, assignedRounds: session.user.assignedRounds || [] };
  const [announcements, chat] = await Promise.all([
    getUnreadAnnouncementCount(user).catch(() => 0),
    getUnreadChatCount(user).catch(() => 0),
  ]);
  const payload = { announcements, chat };
  const accept = request.headers.get("accept") || "";
  if (accept.includes("text/html") && !accept.includes("application/json")) {
    return new Response(
      `<!doctype html><meta charset="utf-8"><title>Unread counts</title><body style="font-family:system-ui;padding:24px;background:#111;color:#eee"><h3>/api/unread-counts</h3><p style="color:#aaa">This endpoint returns JSON for the app sidebar. Direct browser view shown below.</p><pre>${JSON.stringify(payload, null, 2)}</pre></body>`,
      { status: 200, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } },
    );
  }
  return NextResponse.json(payload, { headers: { "Cache-Control": "no-store" } });
}
