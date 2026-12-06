/**
 * SSE sync-update (P7) — pure event shape + classroom filtering.
 * `scope` tags the event kind; classroom rows patch ONLY on scope
 * "sync-update", matching round, valid rowNumber, payload data, and a
 * cell not currently pending a local save. `ping` keep-alives ignored.
 * No PII: payloads never carry phone/email/nationalId.
 */

export const SYNC_UPDATE_SCOPE = "sync-update";

export type SyncUpdateEvent = {
  scope?: string;
  roundName?: string;
  rowNumber?: number;
  data?: Record<string, unknown> | null;
  ping?: boolean;
};

/** Event emitted by syncStudentRowAction + membership ops. */
export function buildSyncUpdateEvent(
  roundName: string,
  rowNumber: number,
  data: Record<string, unknown>,
): Required<Pick<SyncUpdateEvent, "scope" | "roundName" | "rowNumber" | "data">> {
  return { scope: SYNC_UPDATE_SCOPE, roundName, rowNumber, data };
}

/** Safe parse of an SSE `data:` string -> event or null. */
export function parseSyncEvent(raw: string): SyncUpdateEvent | null {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return null;
    return parsed as SyncUpdateEvent;
  } catch {
    return null;
  }
}

/** Classroom-row patch filter. */
export function isClassroomSyncUpdate(
  event: SyncUpdateEvent | null,
  selectedRound: string,
  opts: { pendingRowNumbers?: Set<number>; pendingStudentIds?: Set<string>; rowNumberToId?: (n: number) => string | undefined } = {},
): boolean {
  if (!event || event.ping) return false;
  // scope is optional for back-compat; if present it must be sync-update.
  if (event.scope !== undefined && event.scope !== SYNC_UPDATE_SCOPE) return false;
  if (!event.roundName || event.roundName !== selectedRound) return false;
  if (typeof event.rowNumber !== "number" || !Number.isInteger(event.rowNumber) || event.rowNumber < 1) return false;
  if (event.data === null || event.data === undefined || typeof event.data !== "object") return false;
  if (opts.pendingRowNumbers?.has(event.rowNumber)) return false;
  const id = opts.rowNumberToId?.(event.rowNumber);
  if (id !== undefined && opts.pendingStudentIds?.has(id)) return false;
  return true;
}

/** PII guard: classroom SSE payloads must never carry contact identifiers. */
export function hasNoPii(event: SyncUpdateEvent): boolean {
  const data = event.data ?? {};
  const banned = ["phone", "email", "nationalId", "national_id", "nationalid"];
  return !Object.keys(data).some((k) => banned.includes(k.toLowerCase()));
}
