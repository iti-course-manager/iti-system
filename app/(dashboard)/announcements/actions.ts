"use server";

import { revalidatePath } from "next/cache";
import { logActivity } from "@/lib/activityLogStore";
import { getRequiredSession } from "@/lib/session";
import { createAnnouncement, archiveAnnouncement, markAnnouncementRead, getVisibleAnnouncementsForUser } from "@/lib/announcementStore";
import { createNotificationsForUsers } from "@/lib/notificationFeedStore";
import { getSystemUsers } from "@/lib/users";
import { normalizeEmails, normalizeRoles } from "@/lib/announcements";
import { hasPermission } from "@/lib/permissions";

function canManage(user: { role?: string | null; permissions?: string[] | null }) {
  return user.role === "admin" || user.role === "system_admin" || hasPermission(user, "manage_announcements");
}

export async function createAnnouncementAction(input: {
  title: string;
  body: string;
  audienceAll?: boolean;
  roles?: string[];
  emails?: string[];
  pinned?: boolean;
  expiresAt?: string;
}) {
  const session = await getRequiredSession();
  if (!canManage(session.user)) return { success: false, error: "Unauthorized" };
  const result = await createAnnouncement({
    title: input.title,
    body: input.body,
    createdByEmail: session.user.email || "",
    createdByName: session.user.name || session.user.email || "Admin",
    audienceAll: Boolean(input.audienceAll),
    roles: normalizeRoles(input.roles),
    emails: normalizeEmails(input.emails),
    pinned: Boolean(input.pinned),
    expiresAt: input.expiresAt,
  });
  if (result.success) {
    revalidatePath("/announcements");
    try { await logActivity({ actor: session.user.email || "", action: "system-change", round: "", detail: `Created announcement: ${String(input.title || "").trim()}` }); } catch {}
    try {
      const users = await getSystemUsers();
      const targetRoles = normalizeRoles(input.roles);
      const targetEmails = normalizeEmails(input.emails);
      const targets = users
        .filter((u) => Boolean(input.audienceAll) || targetRoles.some((r) => r === (u.role as string)) || targetEmails.includes(u.email.toLowerCase().trim()))
        .map((u) => u.email)
        .filter((e) => e.toLowerCase().trim() !== (session.user.email || "").toLowerCase().trim());
      await createNotificationsForUsers({
        userEmails: targets,
        kind: "announcement",
        title: `New announcement: ${String(input.title || "").trim().slice(0, 100)}`,
        body: String(input.body || "").trim().slice(0, 220),
        href: "/announcements",
        meta: { announcementId: result.announcement?.id || "" },
      });
    } catch (e) { console.error("announcement notification failed:", e); }
  }
  return result.success ? { success: true } : { success: false, error: result.error };
}

export async function archiveAnnouncementAction(id: string) {
  const session = await getRequiredSession();
  if (!canManage(session.user)) return { success: false, error: "Unauthorized" };
  const result = await archiveAnnouncement(id);
  if (result.success) {
    try { await logActivity({ actor: session.user.email || "", action: "system-change", round: "", detail: `Archived announcement: ${id}` }); } catch {}
    revalidatePath("/announcements");
  }
  return result;
}

export async function markAnnouncementReadAction(id: string) {
  const session = await getRequiredSession();
  const visible = await getVisibleAnnouncementsForUser({ email: session.user.email || "", role: session.user.role });
  if (!visible.some((a) => a.id === id)) return { success: false, error: "Unauthorized" };
  await markAnnouncementRead(id, session.user.email || "");
  revalidatePath("/announcements");
  return { success: true };
}
