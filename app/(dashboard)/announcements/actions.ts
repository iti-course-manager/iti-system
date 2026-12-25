"use server";

import { revalidatePath } from "next/cache";
import { logActivity } from "@/lib/activityLogStore";
import { getRequiredSession } from "@/lib/session";
import { createAnnouncement, archiveAnnouncement, markAnnouncementRead, getVisibleAnnouncementsForUser } from "@/lib/announcementStore";
import { createNotificationsForUsers } from "@/lib/notificationFeedStore";
import { getSystemUsers } from "@/lib/users";
import { normalizeEmails, normalizeRoles } from "@/lib/announcements";

function canManage(role: string) {
  return role === "admin" || role === "system_admin";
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
  if (!canManage(session.user.role)) return { success: false, error: "Unauthorized" };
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
  if (result.success) revalidatePath("/announcements");
  return result.success ? { success: true } : { success: false, error: result.error };
}

export async function archiveAnnouncementAction(id: string) {
  const session = await getRequiredSession();
  if (!canManage(session.user.role)) return { success: false, error: "Unauthorized" };
  const result = await archiveAnnouncement(id);
  if (result.success) revalidatePath("/announcements");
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
