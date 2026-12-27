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

/* ── Persisted exam-appeal workflow (staff-decided, on the spot) ────────── */

/** Reviewer-chosen outcome when a pending appeal is decided. */
export type AppealOutcome = "reject" | "void" | "retake" | "grade_override";

export const APPEAL_OUTCOMES: AppealOutcome[] = ["reject", "void", "retake", "grade_override"];

/** A filed exam appeal against one attempt. No applicant PII beyond the attempt link. */
export type ExamAppeal = {
  id: string;
  attemptId: string;
  course: string;
  reason: string;
  note?: string;
  status: AppealStatus;
  outcome?: AppealOutcome;
  overrideScore?: number;
  filedBy: string;
  filedAt: string;
  decidedBy?: string;
  decidedAt?: string;
  decisionNote?: string;
};

export const EXAM_APPEALS_TAB = "ExamAppeals";
export const EXAM_APPEAL_HEADERS = [
  "AppealId", "AttemptId", "Course", "Reason", "Note", "Status", "Outcome",
  "OverrideScore", "FiledBy", "FiledAt", "DecidedBy", "DecidedAt", "DecisionNote",
] as const;

export function parseExamAppealRow(row: string[]): ExamAppeal | null {
  const id = String(row[0] || "").trim();
  const attemptId = String(row[1] || "").trim();
  if (!id || !attemptId) return null;
  const statusRaw = String(row[5] || "pending").trim().toLowerCase();
  const status: AppealStatus = statusRaw === "approved" || statusRaw === "rejected" ? statusRaw : "pending";
  const outcomeRaw = String(row[6] || "").trim().toLowerCase();
  const overrideRaw = Number(row[7]);
  return {
    id,
    attemptId,
    course: String(row[2] || "").trim(),
    reason: String(row[3] || "").trim(),
    note: String(row[4] || "").trim() || undefined,
    status,
    outcome: (APPEAL_OUTCOMES as string[]).includes(outcomeRaw) ? (outcomeRaw as AppealOutcome) : undefined,
    overrideScore: Number.isFinite(overrideRaw) && String(row[7] ?? "").trim() !== "" ? overrideRaw : undefined,
    filedBy: String(row[8] || "").trim(),
    filedAt: String(row[9] || "").trim(),
    decidedBy: String(row[10] || "").trim() || undefined,
    decidedAt: String(row[11] || "").trim() || undefined,
    decisionNote: String(row[12] || "").trim() || undefined,
  };
}

export function serializeExamAppeal(appeal: ExamAppeal): (string | number)[] {
  return [
    appeal.id, appeal.attemptId, appeal.course, appeal.reason, appeal.note || "",
    appeal.status, appeal.outcome || "", appeal.overrideScore ?? "",
    appeal.filedBy, appeal.filedAt, appeal.decidedBy || "", appeal.decidedAt || "", appeal.decisionNote || "",
  ];
}

export type AppealOutcomeCheck =
  | { valid: true; outcome: AppealOutcome; overrideScore?: number }
  | { valid: false; error: string };

/** Validate a reviewer-chosen outcome against the attempt bounds. */
export function validateAppealOutcome(input: {
  outcome: unknown;
  overrideScore?: unknown;
  attempt: { maxScore: number };
}): AppealOutcomeCheck {
  const outcome = String(input.outcome ?? "").trim().toLowerCase() as AppealOutcome;
  if (!APPEAL_OUTCOMES.includes(outcome)) {
    return { valid: false, error: "Choose an outcome: reject, void, retake, or grade override." };
  }
  if (outcome === "grade_override") {
    const score = Number(input.overrideScore);
    if (!Number.isFinite(score)) return { valid: false, error: "Grade override needs a numeric score." };
    const max = Number(input.attempt.maxScore) || 0;
    if (score < 0 || (max > 0 && score > max)) {
      return { valid: false, error: `Override score must be between 0 and ${max}.` };
    }
    return { valid: true, outcome, overrideScore: score };
  }
  return { valid: true, outcome };
}

export type AppealAttemptLike = {
  status: "in_progress" | "submitted" | "graded" | "expired" | "void";
  score: number;
  maxScore: number;
  passMark: number;
  passed: boolean;
  gradedBy: string;
  gradedAt: string;
  notes: string;
};

/**
 * Compute the attempt patch for a decided appeal (pure).
 * - reject: no attempt change
 * - void: status void, not passed
 * - retake: attempt kept, decision recorded in notes (new attempt can be launched)
 * - grade_override: score replaced, passed recomputed vs passMark, re-graded
 */
export function appealAttemptPatch(
  attempt: AppealAttemptLike,
  outcome: AppealOutcome,
  overrideScore: number | undefined,
  actor: string,
  nowIso: string,
): Partial<AppealAttemptLike> {
  const stamp = `[appeal ${outcome} by ${actor} at ${nowIso}]`;
  const notes = [attempt.notes, stamp].filter(Boolean).join(" ").trim();
  switch (outcome) {
    case "reject":
      return {};
    case "void":
      return { status: "void", passed: false, gradedBy: actor, gradedAt: nowIso, notes };
    case "retake":
      return { notes };
    case "grade_override": {
      const score = Number(overrideScore) || 0;
      return {
        status: "graded",
        score,
        passed: score >= (Number(attempt.passMark) || 0),
        gradedBy: actor,
        gradedAt: nowIso,
        notes,
      };
    }
  }
}
