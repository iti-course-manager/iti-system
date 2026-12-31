// Client-safe user profile primitives. This module must stay free of
// server-only imports (googleapis, fs, bcrypt) so client components can
// import its values without dragging Node built-ins into the browser bundle.

export type SystemUser = {
  email: string;
  passwordHash: string;
  role: string;
  assignedRounds?: string[];
  resetToken?: string;
  tokenExpiry?: string;
  name: string;
  phone: string;
  nationalId: string;
  /** Avatar file token (uploads/avatars/); empty = initials fallback. */
  avatar: string;
  /** K: "dark" | "light" (default "dark"). */
  theme: string;
  /** L: animations on/off (default true). */
  animationsEnabled: boolean;
  /** M: accent hex (default ITI red). */
  accentColor: string;
  /** Optional custom role code (DB `role_definitions`); additive grants only. */
  customRoleCode?: string | null;
  /** Snapshot of the custom role's permission keys at assignment time. */
  customPermissions?: string[];
  /** Resolved effective permissions (base role + custom role). Server-computed. */
  permissions?: string[];
  /** Bumped on password/role/security changes to invalidate existing JWT sessions. */
  sessionVersion?: number;
  rowIndex: number; // 0-indexed mapped to row in sheet
};

/**
 * Test/seed accounts exempt from profile requirements (name/phone/ID).
 * Any @iti.local account is treated as a test account (non-permanent; can be
 * deleted/created by a system admin). The 4 defaults are auto-seeded only on
 * first bootstrap when the user store is empty.
 */
export const TEST_ACCOUNT_EMAILS: ReadonlySet<string> = new Set([
  "admin@iti.local",
  "system@iti.local",
  "instructor@iti.local",
  "coordinator@iti.local",
]);

export function isTestAccount(email: string): boolean {
  const e = email.toLowerCase().trim();
  return TEST_ACCOUNT_EMAILS.has(e) || e.endsWith("@iti.local");
}

/** Client-safe projection: everything except password hash + reset tokens. */
export type SafeSystemUser = Omit<SystemUser, "passwordHash" | "resetToken" | "tokenExpiry">;

export function toSafeUser(user: SystemUser): SafeSystemUser {
  return {
    email: user.email,
    role: user.role,
    assignedRounds: user.assignedRounds,
    name: user.name,
    phone: user.phone,
    nationalId: user.nationalId,
    avatar: user.avatar,
    theme: user.theme,
    animationsEnabled: user.animationsEnabled,
    accentColor: user.accentColor,
    customRoleCode: user.customRoleCode ?? null,
    customPermissions: user.customPermissions ?? [],
    sessionVersion: user.sessionVersion ?? 0,
    rowIndex: user.rowIndex,
  };
}
export function displayNameOf(user: Pick<SystemUser, "name" | "email">): string {
  return user.name.trim() || user.email.split("@")[0];
}

/** Builds the photo URL from a stored avatar token. Empty when none. */
export function avatarUrlFor(avatar: string | undefined | null): string | null {
  if (!avatar || !avatar.trim()) return null;
  return `/api/avatar/${avatar.trim()}`;
}
