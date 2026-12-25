"use server";

import { revalidatePath } from "next/cache";
import { getRequiredSession } from "@/lib/session";
import { createCustomGroup, markChannelRead, sendChatMessage, startOrGetDm, getAllChatDataForExport } from "@/lib/chatStore";
import { normalizeEmails, normalizeRoles } from "@/lib/announcements";
import { checkRateLimit } from "@/lib/rateLimit";

function isAdminRole(role: string) { return role === "admin" || role === "system_admin"; }

export async function sendChatMessageAction(input: { channelId: string; body: string }) {
  const session = await getRequiredSession();
  const rl = checkRateLimit(`chat:${session.user.email || "anon"}`, 20, 60_000);
  if (!rl.allowed) return { success: false, error: "Too many messages. Please wait a moment." };
  const res = await sendChatMessage({
    channelId: input.channelId,
    body: input.body,
    senderEmail: session.user.email || "",
    senderName: session.user.name || session.user.email || "User",
    senderRole: session.user.role,
  });
  if (res.success) revalidatePath("/chat");
  return res;
}

export async function markChatReadAction(channelId: string) {
  const session = await getRequiredSession();
  await markChannelRead(channelId, session.user.email || "");
  return { success: true };
}

export async function createCustomGroupAction(input: { title: string; memberEmails: string[]; memberRoles: string[] }) {
  const session = await getRequiredSession();
  if (!isAdminRole(session.user.role)) return { success: false, error: "Only admins can create groups." };
  const res = await createCustomGroup({
    title: input.title,
    memberEmails: normalizeEmails(input.memberEmails),
    memberRoles: normalizeRoles(input.memberRoles),
    createdBy: session.user.email || "",
  });
  if (res.success) revalidatePath("/chat");
  return res;
}

export async function startDmAction(input: { targetEmail: string; targetName: string }) {
  const session = await getRequiredSession();
  const res = await startOrGetDm({
    userA: { email: session.user.email || "", name: session.user.name || session.user.email || "" },
    userB: { email: input.targetEmail, name: input.targetName || input.targetEmail },
    createdBy: session.user.email || "",
  });
  if (res.success) revalidatePath("/chat");
  return res;
}

export async function exportChatArchiveAction() {
  const session = await getRequiredSession();
  if (session.user.role !== "system_admin") return { success: false, error: "Unauthorized" };
  const data = await getAllChatDataForExport();
  return { success: true, data };
}
