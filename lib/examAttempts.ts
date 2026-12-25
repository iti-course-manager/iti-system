/**
 * Exam attempt: pure types, row parse/build, and verdict mapping.
 * Import-clean so the kiosk UI can render results without server modules.
 *
 * One row is written per submitted attempt. `AnswersJSON` is graded output
 * (never raw correct answers) and is the only answer payload stored.
 */

import { EXAM_ATTEMPTS_TAB, EXAM_ATTEMPT_HEADERS } from "@/lib/quizBank";

export { EXAM_ATTEMPTS_TAB, EXAM_ATTEMPT_HEADERS };

export type ExamMode = "auto" | "manual";
export type ExamStatus = "in_progress" | "submitted" | "graded" | "expired" | "void";
export type InterviewVerdict = "Approved" | "Rejected";

export type ExamAttempt = {
  attemptId: string;
  quizId: string;
  version: number;
  course: string;
  applicantName: string;
  phone: string;
  nationalId: string;
  mode: ExamMode;
  status: ExamStatus;
  startedAt: string;
  deadlineAt: string;
  submittedAt: string;
  score: number;
  maxScore: number;
  passMark: number;
  passed: boolean;
  gradedBy: string;
  gradedAt: string;
  notes: string;
  answersJson: string;
  /** JSON payload from lib/screenChange.ts (count/flagged/maxAllowed/events). */
  screenChanges: string;
};

const MODES: ExamMode[] = ["auto", "manual"];
const STATUSES: ExamStatus[] = [
  "in_progress",
  "submitted",
  "graded",
  "expired",
  "void",
];

function toNumber(value: unknown): number {
  const n = Number(String(value ?? "").trim());
  return Number.isFinite(n) ? n : 0;
}

function toInt(value: unknown): number {
  return Math.trunc(toNumber(value));
}

function asBoolean(value: unknown, fallback: boolean): boolean {
  if (value === undefined || value === null || String(value).trim() === "") return fallback;
  if (typeof value === "boolean") return value;
  const s = String(value).trim().toLowerCase();
  if (s === "true" || s === "1" || s === "yes" || s === "passed") return true;
  if (s === "false" || s === "0" || s === "no" || s === "failed") return false;
  return fallback;
}

export function parseExamAttemptRow(row: string[]): ExamAttempt | null {
  const attemptId = String(row[0] || "").trim();
  if (!attemptId) return null;
  const mode = String(row[7] || "auto").trim().toLowerCase();
  const status = String(row[8] || "submitted").trim().toLowerCase();
  return {
    attemptId,
    quizId: String(row[1] || "").trim(),
    version: Math.max(1, toInt(row[2]) || 1),
    course: String(row[3] || "").trim(),
    applicantName: String(row[4] || "").trim(),
    phone: String(row[5] || "").trim(),
    nationalId: String(row[6] || "").trim(),
    mode: (MODES as string[]).includes(mode) ? (mode as ExamMode) : "auto",
    status: (STATUSES as string[]).includes(status)
      ? (status as ExamStatus)
      : "submitted",
    startedAt: String(row[9] || "").trim(),
    deadlineAt: String(row[10] || "").trim(),
    submittedAt: String(row[11] || "").trim(),
    score: toNumber(row[12]),
    maxScore: toNumber(row[13]),
    passMark: toNumber(row[14]),
    passed: asBoolean(row[15], false),
    gradedBy: String(row[16] || "").trim(),
    gradedAt: String(row[17] || "").trim(),
    notes: String(row[18] || "").trim(),
    answersJson: String(row[19] || ""),
    screenChanges: String(row[20] || ""),
  };
}

export function buildExamAttemptRow(attempt: ExamAttempt): (string | number | boolean)[] {
  return [
    attempt.attemptId,
    attempt.quizId,
    attempt.version,
    attempt.course,
    attempt.applicantName,
    attempt.phone,
    attempt.nationalId,
    attempt.mode,
    attempt.status,
    attempt.startedAt,
    attempt.deadlineAt,
    attempt.submittedAt,
    attempt.score,
    attempt.maxScore,
    attempt.passMark,
    String(attempt.passed),
    attempt.gradedBy,
    attempt.gradedAt,
    attempt.notes,
    attempt.answersJson,
    attempt.screenChanges,
  ];
}

/** Auto-mode verdict: pass → Approved, fail → Rejected. No-show stays pending. */
export function examVerdict(passed: boolean): InterviewVerdict {
  return passed ? "Approved" : "Rejected";
}

/**
 * Manual verdict with staff override. A blank override falls back to the score
 * result so a manual attempt with no explicit verdict still resolves.
 */
export function manualVerdict(
  passed: boolean,
  override?: string | null,
): InterviewVerdict {
  const normalized = String(override ?? "").trim().toLowerCase();
  if (normalized === "approved" || normalized === "pass") return "Approved";
  if (normalized === "rejected" || normalized === "reject" || normalized === "fail") {
    return "Rejected";
  }
  return examVerdict(passed);
}

/** A duplicate submit returns the stored row instead of writing again. */
export function isDuplicateAttempt(
  existing: Pick<ExamAttempt, "attemptId"> | null | undefined,
  attemptId: string,
): boolean {
  return Boolean(existing && existing.attemptId === attemptId);
}

import { canAppeal, type AppealRequest, type AppealPolicy, DEFAULT_APPEAL_POLICY } from "@/lib/appeal";

/** Evaluate whether a failed exam attempt can be appealed (wires appeal policy). */
export function canAppealExamAttempt(input: {
  attempt: Pick<ExamAttempt, "attemptId" | "course" | "applicantName" | "submittedAt" | "passed">;
  previousAppeals?: number;
  now?: number;
  policy?: AppealPolicy;
}): { allowed: boolean; reason?: string } {
  if (input.attempt.passed) return { allowed: false, reason: "already_passed" };
  const nowMs = input.now ?? Date.now();
  const policy = input.policy ?? DEFAULT_APPEAL_POLICY;
  const request: Pick<AppealRequest, "createdAt" | "reason" | "status" | "previousAppeals" | "attempts"> = {
    createdAt: input.attempt.submittedAt || new Date(nowMs).toISOString(),
    reason: "grading_dispute",
    status: "pending",
    previousAppeals: input.previousAppeals ?? 0,
  };
  const result = canAppeal(request, nowMs, policy);
  return { allowed: result.allowed, reason: result.reason };
}
