import { normalizeCareerNationalId, normalizeCareerPhone } from "@/lib/studentCareer";
import { isTestAccount } from "@/lib/userProfile";
import type { UserRole } from "@/lib/types";

/**
 * Pure cross-identity matching primitives & client-safe DTOs for Dual-Identity
 * (Staff + Student) unified profiles. Kept completely free of server-only
 * modules (`googleapis`, `fs`, `bcrypt`) so client components can import types.
 */

export type StaffActivitySummary = {
  at: string;
  action: string;
  round: string;
  course: string;
  detail: string;
};

export type StaffRoundSummary = {
  round: string;
  finalized: boolean;
};

export type StaffAssignmentSummary = {
  id: string;
  course: string;
  startDate: string;
  endDate: string;
  university: string;
  faculty: string;
};

export type StudentExamSummary = {
  attemptId: string;
  quizId: string;
  course: string;
  status: string;
  score: number;
  maxScore: number;
  passMark: number;
  passed: boolean;
  submittedAt: string;
  gradedAt: string;
  screenChanges: number;
};

export type LinkedStaffProfile = {
  email: string;
  name: string;
  role: UserRole;
  avatarUrl: string | null;
  phone: string;
  nationalId: string;
  assignedRounds: StaffRoundSummary[];
  interviewAssignments: StaffAssignmentSummary[];
  recentActivity: StaffActivitySummary[];
  canOpenUserProfile: boolean;
  fullDetailsVisible: boolean;
};

export function formatExamStatusLabel(
  ex: Pick<StudentExamSummary, "status" | "gradedAt" | "passed">,
): "Pending Review" | "In Progress" | "Expired" | "Void" | "Passed" | "Fail" {
  const status = String(ex.status || "").toLowerCase().trim();
  if (status === "in_progress") return "In Progress";
  if (status === "expired") return "Expired";
  if (status === "void") return "Void";
  if (status === "submitted" && !ex.gradedAt) return "Pending Review";
  return ex.passed ? "Passed" : "Fail";
}

/**
 * Finds the matching `SystemUsers` record for a student identity using safe
 * precedence without merging distinct people:
 * 1. Exact 14-digit National ID match (highest priority).
 * 2. Exact normalized Egyptian phone (`>= 10` digits), refusing any user with a
 *    conflicting non-empty 14-digit National ID when `keys.nationalId` is valid.
 * 3. Exact lowercased email match against `keys.emails`, again refusing any
 *    user with a conflicting non-empty 14-digit National ID.
 */
export function findMatchingSystemUser<
  T extends { email: string; phone: string; nationalId: string },
>(
  users: readonly T[],
  keys: { nationalId?: string; phone?: string; emails?: readonly string[] },
): T | null {
  const targetId = normalizeCareerNationalId(keys.nationalId);
  const validTargetId = targetId.length === 14 ? targetId : "";
  const rawPhone = normalizeCareerPhone(keys.phone);
  const validPhone = rawPhone.length >= 10 ? rawPhone : "";
  const targetEmails = new Set(
    (keys.emails ?? [])
      .map((e) => String(e || "").toLowerCase().trim())
      .filter(Boolean),
  );

  const hasConflictingId = (userId: string): boolean => {
    const uid = normalizeCareerNationalId(userId);
    return validTargetId !== "" && uid.length === 14 && uid !== validTargetId;
  };

  const realUsers = users.filter((u) => !isTestAccount(u.email));

  if (validTargetId) {
    const byId = realUsers.filter(
      (u) => normalizeCareerNationalId(u.nationalId) === validTargetId,
    );
    if (byId.length === 1) return byId[0]!;
    if (byId.length > 1) return null;
  }

  if (validPhone) {
    const byPhone = realUsers.filter((u) => {
      if (hasConflictingId(u.nationalId)) return false;
      const up = normalizeCareerPhone(u.phone);
      return up.length >= 10 && up === validPhone;
    });
    if (byPhone.length === 1) return byPhone[0]!;
    if (byPhone.length > 1) return null;
  }

  if (targetEmails.size > 0) {
    const byEmail = realUsers.filter((u) => {
      if (hasConflictingId(u.nationalId)) return false;
      return targetEmails.has(String(u.email || "").toLowerCase().trim());
    });
    if (byEmail.length === 1) return byEmail[0]!;
  }

  return null;
}
