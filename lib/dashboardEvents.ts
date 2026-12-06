import { emitter } from "@/lib/emitter";

// Server-only: wraps the Node EventEmitter. Client components must use
// EventSource against /api/stream instead — never import this module.

export const DASHBOARD_UPDATE_EVENT = "dashboard-update";

export type DashboardUpdateScope =
  | "finalize"
  | "unfinalize"
  | "allocate"
  | "kick"
  | "row-sync"
  | "write-job"
  // P5 round membership hardening:
  | "member-add"
  | "member-remove"
  | "member-transfer"
  | "certificate";

/** Notifies open dashboards that aggregate numbers may have changed. */
export function emitDashboardUpdate(scope: DashboardUpdateScope): void {
  emitter.emit(DASHBOARD_UPDATE_EVENT, { scope, at: Date.now() });
}
