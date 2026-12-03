/**
 * Attendance vocabulary — single source of truth for Day cells.
 *
 * Three statuses (exact casing on write):
 *   - "Present"     — student attended
 *   - "Excused"     — absent but excused (NOT an absence)
 *   - "Not Present" — absent (counts toward maxAbsences)
 *
 * A blank cell is NOT RECORDED: not an absence, not present, not excused.
 * Legacy vocabulary is read tolerantly (dual-read, never silently rewritten
 * here): "Absent" reads as "Not Present", "Attended" reads as "Present".
 * (A separate migration may batch-rewrite legacy cells; reading stays safe.)
 */

export const ATTENDANCE_STATUSES = ["Present", "Excused", "Not Present"] as const;

export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

export const NOT_PRESENT: AttendanceStatus = "Not Present";
export const NOT_RECORDED = "";

/** Default cell value for new Day columns and new membership rows. */
export const DEFAULT_ATTENDANCE: AttendanceStatus = NOT_PRESENT;

/**
 * Canonicalize a raw cell. Blank/unrecorded stays "". Known statuses map to
 * canonical casing; legacy aliases map across; unknown values pass through
 * trimmed (never silently treated as an absence).
 */
export function normalizeAttendance(raw: unknown): string {
  const text = String(raw ?? "").trim();
  if (text === "") return NOT_RECORDED;
  const lower = text.toLowerCase();
  if (lower === "present" || lower === "attended") return "Present";
  if (lower === "excused") return "Excused";
  if (lower === "not present" || lower === "absent") return NOT_PRESENT;
  return text;
}
