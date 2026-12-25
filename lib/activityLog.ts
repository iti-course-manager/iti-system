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
  | "member-transfer"
  // Session & download auditing:
  | "login"
  | "logout"
  | "login-failed"
  | "download"
  // Admin/staff profile + chat group actions:
  | "avatar-change"
  | "chat-group-archive"
  | "system-change";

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
  "login",
  "logout",
  "login-failed",
  "download",
  "avatar-change",
  "chat-group-archive",
  "system-change",
]);

export function isActivityAction(value: string): value is ActivityAction {
  return VALID_ACTIONS.has(value);
}

/** Human labels for filters and badges. */
export const ACTIVITY_ACTION_LABELS: Record<ActivityAction, string> = {
  finalize: "Round finalized",
  unfinalize: "Round reopened",
  allocate: "Allocation",
  kick: "Student kicked",
  "interview-status": "Interview status",
  "member-add": "Member added",
  "member-remove": "Member removed",
  "member-transfer": "Member transferred",
  login: "Signed in",
  logout: "Signed out",
  "login-failed": "Failed sign-in",
  download: "Downloaded",
  "avatar-change": "Profile photo",
  "chat-group-archive": "Chat group archived",
  "system-change": "System change",
};

/** Server-grouped filter for the Activity Logs page. */
export type ActivityFilter = {
  action?: string;
  query?: string;
  /** Inclusive YYYY-MM-DD bounds compared against the entry's UTC day. */
  from?: string;
  to?: string;
};

/** Pure filter used by the logs UI (action + text + date range). */
export function filterActivityEntries(
  entries: readonly ActivityEntry[],
  filter: ActivityFilter,
): ActivityEntry[] {
  const action = String(filter.action ?? "").trim();
  const q = String(filter.query ?? "").trim().toLowerCase();
  const from = String(filter.from ?? "").trim();
  const to = String(filter.to ?? "").trim();
  return entries.filter((e) => {
    if (action && action !== "all" && e.action !== action) return false;
    if (q) {
      const hay = `${e.actor} ${e.action} ${e.round} ${e.detail}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    const day = e.at.slice(0, 10);
    if (from && day < from) return false;
    if (to && day > to) return false;
    return true;
  });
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
    case "login":
      return `${actor} signed in`;
    case "logout":
      return `${actor} signed out`;
    case "login-failed":
      return `${actor} failed to sign in`;
    case "download":
      return `${actor} downloaded ${entry.detail || "a report"}`;
    case "avatar-change":
      return `${actor} updated a profile photo${entry.detail ? ` — ${entry.detail}` : ""}`;
    case "chat-group-archive":
      return `${actor} archived a chat group${entry.detail ? ` — ${entry.detail}` : ""}`;
    case "system-change":
      return `${actor} made a system change${entry.detail ? ` — ${entry.detail}` : ""}`;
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
