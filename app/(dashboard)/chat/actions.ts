"use server";

import { revalidatePath } from "next/cache";
import { getRequiredSession } from "@/lib/session";
import { createCustomGroup, markChannelRead, sendChatMessage, startOrGetDm, getAllChatDataForExport, getChannelForUser, updateCustomGroupMembers, archiveChatChannel, deleteDmChannel, toggleChatReaction, getChannelMembersForDisplay } from "@/lib/chatStore";
import { createNotificationsForUsers } from "@/lib/notificationFeedStore";
import { logActivity } from "@/lib/activityLogStore";
import { getSystemUsers } from "@/lib/users";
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
    assignedRounds: session.user.assignedRounds || [],
  });
  if (res.success) {
    revalidatePath("/chat");
    try {
      const access = await getChannelForUser(input.channelId, { email: session.user.email || "", role: session.user.role, assignedRounds: session.user.assignedRounds || [] });
      if (!("error" in access)) {
        const membersRes = await getChannelMembersForDisplay(access.channel);
        const sender = (session.user.email || "").toLowerCase().trim();
        const targets = membersRes.members.map((m) => m.email).filter((e) => e && e !== sender);
        await createNotificationsForUsers({
          userEmails: targets,
          kind: "chat_message",
          title: `New message in ${access.channel.title}`,
          body: `${session.user.name || session.user.email || "User"}: ${String(input.body || "").trim().slice(0, 160)}`,
          href: `/chat?channel=${encodeURIComponent(input.channelId)}`,
          meta: { channelId: input.channelId, channelTitle: access.channel.title },
          dedupeKey: `chat:${input.channelId}`,
          dedupeWindowMs: 2 * 60 * 1000,
        });
      }
    } catch (e) { console.error("chat message notification failed:", e); }
  }
  return res;
}

export async function markChatReadAction(channelId: string) {
  const session = await getRequiredSession();
  const access = await getChannelForUser(channelId, { email: session.user.email || "", role: session.user.role, assignedRounds: session.user.assignedRounds || [] });
  if ("error" in access) return { success: false, error: access.error };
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
  const rl = checkRateLimit(`dm:${session.user.email || "anon"}`, 20, 60_000);
  if (!rl.allowed) return { success: false, error: "Too many requests. Please wait a moment." };
  const targetEmail = String(input.targetEmail || "").toLowerCase().trim();
  const users = await getSystemUsers();
  const target = users.find((u) => u.email.toLowerCase().trim() === targetEmail);
  if (!target) return { success: false, error: "Target user was not found." };
  if (targetEmail === (session.user.email || "").toLowerCase().trim()) return { success: false, error: "You cannot start a DM with yourself." };
  const res = await startOrGetDm({
    userA: { email: session.user.email || "", name: session.user.name || session.user.email || "" },
    userB: { email: target.email, name: target.name || target.email },
    createdBy: session.user.email || "",
  });
  if (res.success) revalidatePath("/chat");
  return res;
}

export async function archiveCustomGroupAction(input: { channelId: string }) {
  const session = await getRequiredSession();
  if (session.user.role !== "admin" && session.user.role !== "system_admin") return { success: false, error: "Unauthorized" };
  const res = await archiveChatChannel({ channelId: input.channelId, actorEmail: session.user.email || "", actorRole: session.user.role });
  if (res.success) {
    try { await logActivity({ actor: session.user.email || "", action: "chat-group-archive", round: "", detail: `Archived ${res.channel.type}: ${res.channel.title}` }); } catch {}
    revalidatePath("/chat");
  }
  return res;
}
export const archiveDmAction = archiveCustomGroupAction;

export async function deleteDmAction(input: { channelId: string }) {
  const session = await getRequiredSession();
  if (session.user.role !== "admin" && session.user.role !== "system_admin") return { success: false, error: "Unauthorized" };
  const res = await deleteDmChannel({ channelId: input.channelId, actorEmail: session.user.email || "", actorRole: session.user.role });
  if (res.success) {
    try { await logActivity({ actor: session.user.email || "", action: "system-change", round: "", detail: `Deleted DM: ${res.channel.title}` }); } catch {}
    revalidatePath("/chat");
  }
  return res;
}

export async function updateCustomGroupMembersAction(input: { channelId: string; memberEmails: string[]; memberRoles: string[] }) {
  const session = await getRequiredSession();
  if (session.user.role !== "admin" && session.user.role !== "system_admin") return { success: false, error: "Unauthorized" };
  const rl = checkRateLimit(`chat-group-edit:${session.user.email || "anon"}`, 30, 60_000);
  if (!rl.allowed) return { success: false, error: "Too many requests. Please wait a moment." };
  const res = await updateCustomGroupMembers({
    channelId: input.channelId,
    memberEmails: normalizeEmails(input.memberEmails),
    memberRoles: normalizeRoles(input.memberRoles),
    actorEmail: session.user.email || "",
    actorRole: session.user.role,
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


export async function toggleChatReactionAction(input: { channelId: string; messageId: string; emoji: string }) {
  const session = await getRequiredSession();
  const rl = checkRateLimit(`chat-react:${session.user.email || "anon"}`, 60, 60_000);
  if (!rl.allowed) return { success: false, error: "Too many requests. Please wait a moment." };
  const res = await toggleChatReaction({
    channelId: input.channelId,
    messageId: input.messageId,
    emoji: input.emoji,
    email: session.user.email || "",
    role: session.user.role,
    assignedRounds: session.user.assignedRounds || [],
  });
  if (res.success) revalidatePath("/chat");
  return res;
}
