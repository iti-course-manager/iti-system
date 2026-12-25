"use server";

import { revalidatePath } from "next/cache";
import { getRequiredSession } from "@/lib/session";
import { markNotificationsRead } from "@/lib/notificationFeedStore";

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
