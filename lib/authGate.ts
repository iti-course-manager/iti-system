/**
 * Pure role-check helpers for server actions.
 * Import-clean: no server-only dependencies, safe for client and server.
 */

export type UserRole = "system_admin" | "admin" | "instructor" | "coordinator";

/** True only when the role is exactly `system_admin`. */
export function isSystemAdmin(role: UserRole | string | undefined): boolean {
  return role === "system_admin";
}

/** Roles permitted to view (but not mutate) Data Manager tabs. */
export function canViewDataManager(role: UserRole | string | undefined): boolean {
  return role === "system_admin";
}

/** Roles permitted to mutate Data Manager tabs. */
export function canEditDataManager(role: UserRole | string | undefined): boolean {
  return role === "system_admin";
}
