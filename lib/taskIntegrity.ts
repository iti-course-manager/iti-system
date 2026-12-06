export type TaskIntegrityFlag = "" | "ai" | "copied";
export type TaskIntegrityChipVariant = "amber" | "red" | "neutral";

export function validateTaskIntegrityFlag(
  value: unknown,
): { valid: true; value: TaskIntegrityFlag } | { valid: false } {
  if (value === "" || value === "ai" || value === "copied") {
    return { valid: true, value };
  }
  return { valid: false };
}

export function normalizeTaskIntegrityFlag(value: unknown): TaskIntegrityFlag {
  if (typeof value !== "string") return "";
  const normalized = value.trim().toLowerCase();
  return normalized === "ai" || normalized === "copied" ? normalized : "";
}

export function flagChipVariant(flag: TaskIntegrityFlag): TaskIntegrityChipVariant {
  if (flag === "ai") return "amber";
  if (flag === "copied") return "red";
  return "neutral";
}

export function taskSourceHeader(taskHeader: string): string {
  const trimmed = taskHeader.trim();
  return /^task\s+\d+$/i.test(trimmed) ? `${trimmed} Source` : `${trimmed} Source`;
}

export function isTaskSourceHeader(header: string, taskHeader: string): boolean {
  return header.trim().toLowerCase() === taskSourceHeader(taskHeader).trim().toLowerCase();
}
