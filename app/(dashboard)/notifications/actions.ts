"use server";

import { revalidatePath } from "next/cache";
import { getRequiredSession } from "@/lib/session";
import { markNotificationsRead, setNotificationPrefsForUser } from "@/lib/notificationFeedStore";
import { logActivity } from "@/lib/activityLogStore";
import type { NotificationKind } from "@/lib/notificationFeed";

export async function markAllNotificationsReadAction() {
  const session = await getRequiredSession();
  await markNotificationsRead(session.user.email || "");
  revalidatePath("/notifications");
  return { success: true };
}

export async function markNotificationReadAction(id: string) {
  const session = await getRequiredSession();
  await markNotificationsRead(session.user.email || "", [id]);
  revalidatePath("/notifications");
  return { success: true };
}

export async function saveNotificationPrefsAction(mutedKinds: NotificationKind[]) {
  const session = await getRequiredSession();
  await setNotificationPrefsForUser(session.user.email || "", mutedKinds);
  revalidatePath("/notifications");
  try { await logActivity({ actor: session.user.email || "", action: "system-change", round: "", detail: `Updated notification prefs (muted: ${mutedKinds.join(", ") || "none"})` }); } catch {}
  return { success: true };
}
