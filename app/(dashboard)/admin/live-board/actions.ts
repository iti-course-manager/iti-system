"use server";

import { revalidatePath } from "next/cache";
import { logActivity } from "@/lib/activityLogStore";
import { getRequiredSession } from "@/lib/session";
import { upsertManualTask, deleteManualTask, restoreManualTask } from "@/lib/manualTaskStore";
import { normalizeManualTaskStatus } from "@/lib/manualTasks";
import { createNotificationsForUsers } from "@/lib/notificationFeedStore";
import { hasPermission } from "@/lib/permissions";

function canManage(user: { role?: string | null; permissions?: string[] | null }) {
  return user.role === "admin" || user.role === "system_admin" || hasPermission(user, "manage_manual_tasks");
}

export async function saveManualTaskAction(input: {
  id?: string;
  title: string;
  details?: string;
  course?: string;
  round?: string;
  when?: string;
  assignees?: string[];
  status?: string;
}) {
  const session = await getRequiredSession();
  if (!canManage(session.user)) return { success: false, error: "Unauthorized" };
  const result = await upsertManualTask({
    id: input.id,
    title: input.title,
    details: input.details,
    course: input.course,
    round: input.round,
    when: input.when,
    assignees: input.assignees || [],
    status: normalizeManualTaskStatus(input.status),
    createdBy: session.user.email || session.user.name || "admin",
  });
  if (result.success) {
    revalidatePath("/admin/live-board");
    revalidatePath("/admin/operations");
    try { await logActivity({ actor: session.user.email || "", action: "system-change", round: input.round || "", detail: `${input.id ? "Updated" : "Created"} manual task: ${String(input.title || "").trim()}` }); } catch {}
    try {
      const assignees = (input.assignees || []).map((e) => String(e).toLowerCase().trim()).filter(Boolean);
      const actor = (session.user.email || "").toLowerCase().trim();
      await createNotificationsForUsers({
        userEmails: assignees.filter((e) => e !== actor),
        kind: "task_assigned",
        title: `Task assigned: ${String(input.title || "").trim().slice(0, 100)}`,
        body: [input.course, input.round, input.when ? new Date(input.when).toLocaleString() : ""].filter(Boolean).join(" • ").slice(0, 220) || "You have a new assigned task.",
        href: "/notifications",
        meta: { taskId: result.task?.id || input.id || "", round: input.round || "", course: input.course || "" },
      });
    } catch (e) { console.error("task notification failed:", e); }
  }
  return result;
}

export async function deleteManualTaskAction(taskId: string) {
  const session = await getRequiredSession();
  if (!canManage(session.user)) return { success: false, error: "Unauthorized" };
  const result = await deleteManualTask(taskId);
  if (result.success) {
    revalidatePath("/admin/live-board");
    try { await logActivity({ actor: session.user.email || "", action: "system-change", round: "", detail: `Deleted manual task: ${taskId}`, objectType: "manual_task", objectId: taskId }); } catch {}
  }
  return result;
}

export async function restoreManualTaskAction(taskId: string) {
  const session = await getRequiredSession();
  if (!canManage(session.user)) return { success: false, error: "Unauthorized" };
  const result = await restoreManualTask(taskId);
  if (result.success) {
    revalidatePath("/admin/live-board");
    try { await logActivity({ actor: session.user.email || "", action: "system-change", round: "", detail: `Restored manual task: ${taskId}`, objectType: "manual_task", objectId: taskId }); } catch {}
  }
  return result;
}
