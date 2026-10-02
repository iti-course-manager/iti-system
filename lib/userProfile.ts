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
  rowIndex: number; // 0-indexed mapped to row in sheet
};

/**
 * Test/seed accounts exempt from profile requirements (name/phone/ID).
 * Compared lowercased/trimmed, matching the email normalization.
 */
export const TEST_ACCOUNT_EMAILS: ReadonlySet<string> = new Set([
  "admin@iti.local",
  "system@iti.local",
  "instructor@iti.local",
  "coordinator@iti.local",
]);

export function isTestAccount(email: string): boolean {
  return TEST_ACCOUNT_EMAILS.has(email.toLowerCase().trim());
}

/** Display name with email-prefix fallback for legacy rows. */
export function displayNameOf(user: Pick<SystemUser, "name" | "email">): string {
  return user.name.trim() || user.email.split("@")[0];
}

/** Builds the photo URL from a stored avatar token. Empty when none. */
export function avatarUrlFor(avatar: string | undefined | null): string | null {
  if (!avatar || !avatar.trim()) return null;
  return `/api/avatar/${avatar.trim()}`;
}
