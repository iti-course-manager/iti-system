/**
 * Activity feed primitives — pure row parsing/serialization for the
 * ActivityLog settings tab. Import-clean on purpose: client components and
 * tests import from here; all Sheets I/O lives in lib/activityLogStore.ts.
 */

export const ACTIVITY_LOG_TAB = "ActivityLog";

export const ACTIVITY_HEADERS = ["At", "Actor", "Action", "Round", "Detail"];

export type ActivityAction =
  | "finalize"
  | "unfinalize"
  | "allocate"
  | "kick"
  | "interview-status"
  // P5 round membership hardening (no PII; actor email only):
  | "member-add"
  | "member-remove"
  | "member-transfer";

export type ActivityEntry = {
  /** ISO timestamp. */
  at: string;
  actor: string;
  action: ActivityAction;
  round: string;
  detail: string;
};

const VALID_ACTIONS = new Set<string>([
  "finalize",
  "unfinalize",
  "allocate",
  "kick",
  "interview-status",
  "member-add",
  "member-remove",
  "member-transfer",
]);

export function isActivityAction(value: string): value is ActivityAction {
  return VALID_ACTIONS.has(value);
}

/** Human sentence for feed rendering ("X finalized R1 — …"). */
export function describeActivity(entry: ActivityEntry): string {
  const actor = entry.actor || "Someone";
  const round = entry.round ? ` "${entry.round}"` : "";
  switch (entry.action) {
    case "finalize":
      return `${actor} finalized${round}`;
    case "unfinalize":
      return `${actor} reopened${round}`;
    case "allocate":
      return `${actor} allocated students to${round}`;
    case "kick":
      return `${actor} removed a student from${round}`;
    case "interview-status":
      return `${actor} updated interview statuses`;
    case "member-add":
      return `${actor} added a student to${round}`;
    case "member-remove":
      return `${actor} removed a student from${round}`;
    case "member-transfer":
      return `${actor} transferred a student${round}`;
  }
}

/** Pure row parser (header + data rows as read from the sheet). */
export function parseActivityRows(rows: string[][]): ActivityEntry[] {
  if (rows.length <= 1) return [];
  return rows
    .slice(1)
    .map((row) => ({
      at: String(row[0] ?? "").trim(),
      actor: String(row[1] ?? "").trim(),
      action: String(row[2] ?? "").trim(),
      round: String(row[3] ?? "").trim(),
      detail: String(row[4] ?? "").trim(),
    }))
    .filter((e) => e.at && isActivityAction(e.action))
    .map((e) => ({ ...e, action: e.action as ActivityAction }));
}

export function serializeActivityEntry(entry: ActivityEntry): string[] {
  return [entry.at, entry.actor, entry.action, entry.round, entry.detail];
}
