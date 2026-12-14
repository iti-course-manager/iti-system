/**
 * Retake / Appeal policy logic (P8).
 *
 * Pure/import-clean. Governs whether a student may appeal a rejected/failed
 * exam attempt and what decision an admin review should reach. Round status
 * transitions (Retake/Appeal) live in lib/roundPolicy.ts; this module owns the
 * appeal request lifecycle and decision rules.
 */

export type AppealStatus = "pending" | "approved" | "rejected";
export type AppealDecision = "grant_retake" | "deny" | "schedule_review";

export type AppealPolicy = {
  /** Maximum number of appeals allowed per (student, course, round). */
  maxAppealsPerRound: number;
  /** Days after the attempt submit time within which an appeal may be filed. */
  appealWindowDays: number;
  /** Reasons accepted for an appeal. */
  allowedReasons: string[];
};

export const DEFAULT_APPEAL_POLICY: AppealPolicy = {
  maxAppealsPerRound: 1,
  appealWindowDays: 7,
  allowedReasons: ["technical_issue", "medical", "grievance", "grading_dispute"],
};

export type AppealRequest = {
  id: string;
  attemptId: string;
  studentId: string;
  studentName: string;
  course: string;
  round: string;
  reason: string;
  status: AppealStatus;
  createdAt: string; // ISO
  reviewedBy?: string;
  reviewedAt?: string;
  decision?: AppealDecision;
  notes?: string;
  /** Appeals already decided for this (student, course, round). */
  previousAppeals?: number;
  /** Attempts already taken for this (student, course, round). */
  attempts?: number;
};

export type AppealEvidence = {
  hasEvidence: boolean;
  verified: boolean;
  notes?: string;
};

export type AppealEligibility = {
  allowed: boolean;
  reason?: "appeal_window_expired" | "max_appeals_reached" | "reason_not_allowed" | "already_decided";
};

/** Days in milliseconds. */
const DAY_MS = 24 * 60 * 60 * 1000;

/** True when `submittedAt` is within `windowDays` of `now`. */
export function isAppealWindowOpen(
  submittedAt: string,
  nowMs: number,
  windowDays: number,
): boolean {
  const submitted = Date.parse(submittedAt);
  if (!Number.isFinite(submitted)) return false;
  const elapsed = nowMs - submitted;
  return elapsed >= 0 && elapsed <= windowDays * DAY_MS;
}

/**
 * Determines whether a new appeal may be filed for an attempt.
 * Checks: appeal window not expired, max appeals not reached, reason allowed,
 * and no already-decided appeal.
 */
export function canAppeal(
  request: Pick<
    AppealRequest,
    "createdAt" | "reason" | "status" | "previousAppeals" | "attempts"
  >,
  nowMs: number,
  policy: AppealPolicy,
): AppealEligibility {
  if (request.status !== "pending") {
    return { allowed: false, reason: "already_decided" };
  }
  if (!isAppealWindowOpen(request.createdAt, nowMs, policy.appealWindowDays)) {
    return { allowed: false, reason: "appeal_window_expired" };
  }
  const previous = Number(request.previousAppeals ?? 0);
  if (Number.isFinite(policy.maxAppealsPerRound) && previous >= policy.maxAppealsPerRound) {
    return { allowed: false, reason: "max_appeals_reached" };
  }
  const reason = String(request.reason || "").trim().toLowerCase();
  if (!policy.allowedReasons.includes(reason)) {
    return { allowed: false, reason: "reason_not_allowed" };
  }
  return { allowed: true };
}

/**
 * Evaluates an appeal and returns a decision. A verified appeal with evidence
 * within policy is granted a retake; otherwise it is denied (or scheduled for
 * review when evidence is present but unverified).
 */
export function evaluateAppeal(
  request: Pick<AppealRequest, "reason" | "status">,
  evidence: AppealEvidence,
  policy: AppealPolicy,
): AppealDecision {
  if (request.status !== "pending") return "deny";
  const reason = String(request.reason || "").trim().toLowerCase();
  if (!policy.allowedReasons.includes(reason)) return "deny";

  if (evidence.hasEvidence && evidence.verified) return "grant_retake";
  if (evidence.hasEvidence && !evidence.verified) return "schedule_review";
  return "deny";
}
