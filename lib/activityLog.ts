/**
 * Activity feed primitives — pure row parsing/serialization for the
 * ActivityLog settings tab. Import-clean on purpose: client components and
 * tests import from here; all Sheets I/O lives in lib/activityLogStore.ts.
 */

export const ACTIVITY_LOG_TAB = "ActivityLog";

export const ACTIVITY_HEADERS = ["At", "Actor", "Action", "Round", "Detail", "MetadataJSON"];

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
  | "appeal-filed"
  | "appeal-decided"
  | "system-change";

export type ActivityEntry = {
  /** ISO timestamp. */
  at: string;
  actor: string;
  action: ActivityAction;
  round: string;
  detail: string;
  /** Structured object link (e.g. entity kind + id) — never PII. */
  objectType?: string;
  objectId?: string;
  /** Small allowlisted payload (strings/numbers/booleans only, redacted). */
  metadata?: Record<string, string | number | boolean>;
};

const SENSITIVE_METADATA_KEYS = new Set([
  "phone", "mobile", "nationalid", "national_id", "password", "passwordhash",
  "token", "resettoken", "secret", "apikey", "api_key", "authorization", "cookie",
]);

/**
 * Sanitize caller-supplied audit metadata: allowlisted scalar values only,
 * sensitive keys dropped, capped size/count. Never throws.
 */
export function sanitizeActivityMetadata(
  input: Record<string, unknown> | undefined | null,
): Record<string, string | number | boolean> | undefined {
  if (!input || typeof input !== "object" || Array.isArray(input)) return undefined;
  const out: Record<string, string | number | boolean> = {};
  for (const [rawKey, value] of Object.entries(input)) {
    const key = rawKey.trim().slice(0, 40);
    if (!key || SENSITIVE_METADATA_KEYS.has(key.toLowerCase().replace(/[^a-z0-9_]/g, ""))) continue;
    if (typeof value === "string") out[key] = value.trim().slice(0, 200);
    else if (typeof value === "number" && Number.isFinite(value)) out[key] = value;
    else if (typeof value === "boolean") out[key] = value;
    if (Object.keys(out).length >= 12) break;
  }
  if (Object.keys(out).length === 0) return undefined;
  if (JSON.stringify(out).length > 2000) {
    return { truncated: true };
  }
  return out;
}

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
  "appeal-filed",
  "appeal-decided",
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
  "appeal-filed": "Exam appeal filed",
  "appeal-decided": "Exam appeal decided",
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
      const hay = `${e.actor} ${e.action} ${e.round} ${e.detail} ${e.objectType ?? ""} ${e.objectId ?? ""}`.toLowerCase();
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
    case "appeal-filed":
      return `${actor} filed an exam appeal${entry.detail ? ` — ${entry.detail}` : ""}`;
    case "appeal-decided":
      return `${actor} decided an exam appeal${entry.detail ? ` — ${entry.detail}` : ""}`;
    case "system-change":
      return `${actor} made a system change${entry.detail ? ` — ${entry.detail}` : ""}`;
  }
}

function parseMetadataCell(cell: string): { objectType?: string; objectId?: string; metadata?: Record<string, string | number | boolean> } {
  const raw = String(cell ?? "").trim();
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const objectType = typeof parsed.objectType === "string" ? parsed.objectType.trim().slice(0, 60) : undefined;
    const objectId = typeof parsed.objectId === "string" ? parsed.objectId.trim().slice(0, 120) : undefined;
    const metadata = sanitizeActivityMetadata(
      parsed.metadata && typeof parsed.metadata === "object" && !Array.isArray(parsed.metadata)
        ? (parsed.metadata as Record<string, unknown>)
        : undefined,
    );
    return {
      ...(objectType ? { objectType } : {}),
      ...(objectId ? { objectId } : {}),
      ...(metadata ? { metadata } : {}),
    };
  } catch {
    return {};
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
      // Column F is optional (older tabs/rows have only A:E).
      ...parseMetadataCell(String(row[5] ?? "")),
    }))
    .filter((e) => e.at && isActivityAction(e.action))
    .map((e) => ({ ...e, action: e.action as ActivityAction }));
}

export function serializeActivityEntry(entry: ActivityEntry): string[] {
  const metadata = sanitizeActivityMetadata(entry.metadata as Record<string, unknown> | undefined);
  const payload =
    entry.objectType || entry.objectId || metadata
      ? JSON.stringify({
          ...(entry.objectType ? { objectType: String(entry.objectType).trim().slice(0, 60) } : {}),
          ...(entry.objectId ? { objectId: String(entry.objectId).trim().slice(0, 120) } : {}),
          ...(metadata ? { metadata } : {}),
        })
      : "";
  return [entry.at, entry.actor, entry.action, entry.round, entry.detail, payload.slice(0, 2000)];
}
