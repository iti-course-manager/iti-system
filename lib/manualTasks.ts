/**
 * Manual admin/staff tasks (not classroom tasks). Pure/import-clean.
 */

export type ManualTaskStatus = "open" | "in_progress" | "done";

export type ManualTask = {
  id: string;
  title: string;
  details: string;
  /** Optional related course name. */
  course: string;
  /** Optional related round name. */
  round: string;
  /** Optional schedule/time label. */
  when: string;
  /** Assignee emails (system users). */
  assignees: string[];
  status: ManualTaskStatus;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  /** Soft-delete timestamp; set by delete (task hidden, restorable). */
  deletedAt?: string | null;
};

export const MANUAL_TASKS_TAB = "ManualTasks";
export const MANUAL_TASK_HEADERS = [
  "Id",
  "Title",
  "Details",
  "Course",
  "Round",
  "When",
  "Assignees",
  "Status",
  "CreatedBy",
  "CreatedAt",
  "UpdatedAt",
  "DeletedAt",
] as const;

export function normalizeManualTaskStatus(value: unknown): ManualTaskStatus {
  const s = String(value || "").trim().toLowerCase();
  if (s === "done" || s === "completed") return "done";
  if (s === "in_progress" || s === "in-progress" || s === "doing") return "in_progress";
  return "open";
}

export function parseManualTaskRow(row: string[]): ManualTask | null {
  const id = String(row[0] || "").trim();
  const title = String(row[1] || "").trim();
  if (!id || !title) return null;
  return {
    id,
    title,
    details: String(row[2] || "").trim(),
    course: String(row[3] || "").trim(),
    round: String(row[4] || "").trim(),
    when: String(row[5] || "").trim(),
    assignees: String(row[6] || "")
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
    status: normalizeManualTaskStatus(row[7]),
    createdBy: String(row[8] || "").trim(),
    createdAt: String(row[9] || "").trim(),
    updatedAt: String(row[10] || "").trim(),
    deletedAt: String(row[11] || "").trim() || null,
  };
}

export function serializeManualTask(task: ManualTask): string[] {
  return [
    task.id,
    task.title,
    task.details,
    task.course,
    task.round,
    task.when,
    task.assignees.join(", "),
    task.status,
    task.createdBy,
    task.createdAt,
    task.updatedAt,
    task.deletedAt || "",
  ];
}

export function manualTaskStatusLabel(status: ManualTaskStatus): string {
  if (status === "done") return "Done";
  if (status === "in_progress") return "In progress";
  return "Open";
}
