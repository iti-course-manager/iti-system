/**
 * Permission catalog + dynamic role resolution (pure/import-clean).
 *
 * Base roles stay fixed (`system_admin|admin|instructor|coordinator`) for
 * homes, chat groups, and round scope. Custom roles grant *additional*
 * permissions on top of the base role — they never remove base access and
 * never override hard system-admin-only guards (user management, env
 * settings, DB sync, Data Manager), which stay role-checked in the actions.
 */

export type PermissionKey =
  | "view_dashboard"
  | "view_applicants"
  | "decide_applicants"
  | "view_contact_pii"
  | "view_full_national_id"
  | "manage_interviews"
  | "run_quizzes"
  | "decide_appeals"
  | "manage_questionbank"
  | "manage_allocation"
  | "manage_classroom"
  | "manage_courses"
  | "manage_announcements"
  | "manage_manual_tasks"
  | "view_reports"
  | "export_reports_scoped"
  | "export_all_reports"
  | "view_notifications_log"
  | "view_auditlog"
  | "manage_site_settings"
  | "manage_roles";

export const PERMISSION_CATALOG: Array<{
  key: PermissionKey;
  label: string;
  group: string;
}> = [
  { key: "view_dashboard", label: "View dashboard", group: "Operations" },
  { key: "view_applicants", label: "View applicants (in scope)", group: "Admissions" },
  { key: "decide_applicants", label: "Decide applicants (approve / reject / waitlist)", group: "Admissions" },
  { key: "view_contact_pii", label: "View contact PII (phones)", group: "Privacy" },
  { key: "view_full_national_id", label: "View full National IDs", group: "Privacy" },
  { key: "manage_interviews", label: "Manage interview slots & assignments", group: "Interviews" },
  { key: "run_quizzes", label: "Run exams / quizzes", group: "Interviews" },
  { key: "decide_appeals", label: "Decide exam appeals", group: "Interviews" },
  { key: "manage_questionbank", label: "Manage question bank", group: "Academics" },
  { key: "manage_allocation", label: "Manage allocation & rounds", group: "Academics" },
  { key: "manage_courses", label: "Manage course profiles & settings", group: "Academics" },
  { key: "manage_classroom", label: "Manage classroom rows & grades", group: "Classroom" },
  { key: "manage_announcements", label: "Create / archive announcements", group: "Communication" },
  { key: "manage_manual_tasks", label: "Manage manual tasks", group: "Communication" },
  { key: "view_reports", label: "View reports", group: "Reports" },
  { key: "export_reports_scoped", label: "Export scoped reports (own rounds)", group: "Reports" },
  { key: "export_all_reports", label: "Export full datasets & PII columns", group: "Reports" },
  { key: "view_notifications_log", label: "View notification delivery log", group: "Governance" },
  { key: "view_auditlog", label: "View audit/activity log", group: "Governance" },
  { key: "manage_site_settings", label: "Manage site & admission settings", group: "Administration" },
  { key: "manage_roles", label: "Create roles & assign permissions", group: "Administration" },
];

export const ALL_PERMISSION_KEYS: PermissionKey[] = PERMISSION_CATALOG.map((p) => p.key);

const VALID_KEYS = new Set<string>(ALL_PERMISSION_KEYS);

export function isPermissionKey(value: unknown): value is PermissionKey {
  return typeof value === "string" && VALID_KEYS.has(value);
}

/** Keep only known permission keys (dedupe, order by catalog). */
export function normalizePermissionKeys(input: unknown): PermissionKey[] {
  if (!Array.isArray(input)) return [];
  const wanted = new Set(input.filter(isPermissionKey));
  return ALL_PERMISSION_KEYS.filter((k) => wanted.has(k));
}

const STAFF_SCOPED: PermissionKey[] = [
  "view_dashboard",
  "view_applicants",
  "manage_interviews",
  "run_quizzes",
  "manage_classroom",
  "view_reports",
  "export_reports_scoped",
];

export const DEFAULT_ROLE_PERMISSIONS: Record<string, PermissionKey[]> = {
  system_admin: [...ALL_PERMISSION_KEYS],
  // Admins get everything except role management (system-admin only by design).
  admin: ALL_PERMISSION_KEYS.filter((k) => k !== "manage_roles") as PermissionKey[],
  instructor: [...STAFF_SCOPED],
  coordinator: [
    "view_dashboard",
    "view_applicants",
    "manage_interviews",
    "run_quizzes",
    "view_reports",
    "export_reports_scoped",
  ],
};

/**
 * Effective permissions = base-role permissions ∪ custom-role grants.
 * `system_admin` always has every permission. Unknown roles get none.
 * For built-in roles (except system_admin), `baseRolePermissions` may come from
 * a DB role_definition override (managed by system_admin); defaults are used
 * when no override is provided.
 */
export function resolveEffectivePermissions(input: {
  role: string | undefined | null;
  customPermissions?: readonly string[] | null;
  sessionPermissions?: readonly string[] | null;
  baseRolePermissions?: readonly string[] | null;
}): PermissionKey[] {
  const role = String(input.role || "").trim().toLowerCase();
  if (role === "system_admin") return [...ALL_PERMISSION_KEYS];
  const base = new Set<PermissionKey>(
    input.baseRolePermissions !== undefined && input.baseRolePermissions !== null
      ? normalizePermissionKeys(input.baseRolePermissions)
      : (DEFAULT_ROLE_PERMISSIONS[role] ?? [])
  );
  const hasCustom = input.customPermissions !== undefined && input.customPermissions !== null;
  for (const key of normalizePermissionKeys(input.customPermissions)) base.add(key);
  if (!hasCustom && input.sessionPermissions !== undefined && input.sessionPermissions !== null) {
    // Legacy callers with only a session snapshot (no DB customPermissions supplied)
    // still honor validated catalog keys; when customPermissions IS supplied, never widen via session.
    return ALL_PERMISSION_KEYS.filter((k) => base.has(k) || normalizePermissionKeys(input.sessionPermissions).includes(k));
  }
  return ALL_PERMISSION_KEYS.filter((k) => base.has(k));
}

export function hasPermission(
  user: { role?: string | null; permissions?: readonly string[] | null; customPermissions?: readonly string[] | null } | null | undefined,
  key: PermissionKey,
): boolean {
  if (!user) return false;
  if (String(user.role || "").toLowerCase() === "system_admin") return true;
  const effective = resolveEffectivePermissions({
    role: user.role,
    customPermissions: user.customPermissions ?? undefined,
    sessionPermissions: user.permissions ?? undefined,
  });
  return effective.includes(key);
}

/** A builtin role definition row (DB collection `role_definitions`). */
export type RoleDefinition = {
  code: string;
  name: string;
  description: string;
  isSystem: boolean;
  permissions: PermissionKey[];
  createdAt: string;
  updatedAt: string;
};

export const BUILTIN_ROLE_CODES = ["system_admin", "admin", "instructor", "coordinator"] as const;
