/**
 * Screen-change detection primitives (P8).
 *
 * Pure/import-clean: no Sheets, no DOM. The quiz client records
 * `visibilitychange` / `blur` / `focus` / `pageshow` events and hands the
 * list to these helpers, which count switches and flag attempts that exceed
 * the allowed threshold. `QuizAttempt.screen_changes` stores the JSON payload
 * produced by `buildScreenChangesPayload`.
 */

export type ScreenChangeType =
  | "tab_switch"
  | "window_blur"
  | "window_focus"
  | "other";

export type ScreenChangeRecord = {
  type: ScreenChangeType;
  timestamp: number;
  /** Page URL where the change occurred (client-supplied, not validated). */
  url?: string;
};

export type ScreenChangesPayload = {
  count: number;
  flagged: boolean;
  maxAllowed: number;
  events: ScreenChangeRecord[];
};

/** Default maximum tab/window switches before an attempt is flagged. */
export const DEFAULT_MAX_SCREEN_CHANGES = 3;

/**
 * Classifies a browser event name into a screen-change type.
 * `visibilitychange` and `pageshow` indicate tab/window switches;
 * `blur`/`focus` indicate window focus loss/regain; anything else is `other`.
 */
export function classifyScreenChangeEvent(eventName: string): ScreenChangeType {
  const name = String(eventName || "").toLowerCase();
  if (name === "visibilitychange" || name === "pageshow") return "tab_switch";
  if (name === "blur") return "window_blur";
  if (name === "focus") return "window_focus";
  return "other";
}

/** Total number of screen-change records. */
export function countScreenChanges(events: ScreenChangeRecord[]): number {
  return Array.isArray(events) ? events.length : 0;
}

/** True when the switch count exceeds the allowed maximum. */
export function isExcessiveScreenChanges(
  count: number,
  maxAllowed: number = DEFAULT_MAX_SCREEN_CHANGES,
): boolean {
  return Number.isFinite(count) && count > maxAllowed;
}

/**
 * Builds the `screen_changes` JSON payload stored on an attempt: total count,
 * whether it exceeds the threshold, the max allowed, and the raw records.
 */
export function buildScreenChangesPayload(
  events: ScreenChangeRecord[],
  maxAllowed: number = DEFAULT_MAX_SCREEN_CHANGES,
): ScreenChangesPayload {
  const normalized = Array.isArray(events) ? events : [];
  const count = normalized.length;
  return {
    count,
    flagged: isExcessiveScreenChanges(count, maxAllowed),
    maxAllowed,
    events: [...normalized],
  };
}

export type ScreenChangeTracker = {
  /** Number of recorded screen-change events. */
  readonly count: number;
  /** Records one browser event (classified via `classifyScreenChangeEvent`). */
  record: (eventName: string, url?: string) => void;
  /** Builds the payload for the events recorded so far. */
  snapshot: () => ScreenChangesPayload;
  /** Clears all recorded events. */
  reset: () => void;
};

/**
 * Creates a stateful tracker for a live exam session. Call `record` from the
 * `visibilitychange` / `blur` / `focus` / `pageshow` handlers and `snapshot`
 * once on submit to build the stored payload.
 */
export function createScreenChangeTracker(options?: {
  now?: () => number;
  maxAllowed?: number;
}): ScreenChangeTracker {
  const clock = options?.now ?? (() => Date.now());
  const maxAllowed = options?.maxAllowed ?? DEFAULT_MAX_SCREEN_CHANGES;
  const events: ScreenChangeRecord[] = [];

  return {
    get count() {
      return events.length;
    },
    record(eventName, url) {
      const entry: ScreenChangeRecord = {
        type: classifyScreenChangeEvent(eventName),
        timestamp: clock(),
      };
      if (url) entry.url = url;
      events.push(entry);
    },
    snapshot() {
      return buildScreenChangesPayload(events, maxAllowed);
    },
    reset() {
      events.length = 0;
    },
  };
}

/**
 * Parses a stored `screen_changes` JSON payload. Returns null for blank,
 * malformed, or structurally invalid content so legacy/blank rows are safe.
 */
export function parseScreenChangesPayload(
  raw: string | undefined | null,
): ScreenChangesPayload | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<ScreenChangesPayload> | null;
    if (!parsed || typeof parsed !== "object") return null;
    if (typeof parsed.count !== "number" || typeof parsed.flagged !== "boolean") return null;
    if (typeof parsed.maxAllowed !== "number" || !Array.isArray(parsed.events)) return null;
    return {
      count: parsed.count,
      flagged: parsed.flagged,
      maxAllowed: parsed.maxAllowed,
      events: parsed.events as ScreenChangeRecord[],
    };
  } catch {
    return null;
  }
}
