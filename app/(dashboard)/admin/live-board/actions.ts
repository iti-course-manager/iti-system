"use server";

import { revalidatePath } from "next/cache";
import { logActivity } from "@/lib/activityLogStore";
import { getRequiredSession } from "@/lib/session";
import { upsertManualTask, deleteManualTask } from "@/lib/manualTaskStore";
import { normalizeManualTaskStatus } from "@/lib/manualTasks";

function canManage(role: string) { return role === "admin" || role === "system_admin"; }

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
  if (!canManage(session.user.role)) return { success: false, error: "Unauthorized" };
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
  }
  return result;
}

export async function deleteManualTaskAction(taskId: string) {
  const session = await getRequiredSession();
  if (!canManage(session.user.role)) return { success: false, error: "Unauthorized" };
  const result = await deleteManualTask(taskId);
  if (result.success) revalidatePath("/admin/live-board");
  return result;
}
