/**
 * Round scheduling / capacity / interview status transition policy.
 * Pure/import-clean.
 */

export type RoundCapacityConfig = {
  courseCapacity: number;
  roundCapacity: number;
};

export type RoundCapacityInput = {
  courseCount: number;
  roundCount: number;
  config: RoundCapacityConfig;
};

export type RoundCapacityResult =
  | { allowed: true }
  | { allowed: false; reason: "course_full" | "round_full" };

export function evaluateRoundCapacity(input: RoundCapacityInput): RoundCapacityResult {
  const { courseCount, roundCount, config } = input;
  if (Number.isFinite(config.roundCapacity) && config.roundCapacity > 0 && roundCount >= config.roundCapacity) {
    return { allowed: false, reason: "round_full" };
  }
  if (Number.isFinite(config.courseCapacity) && config.courseCapacity > 0 && courseCount >= config.courseCapacity) {
    return { allowed: false, reason: "course_full" };
  }
  return { allowed: true };
}

export type InterviewStatus =
  | "Pending"
  | "Scheduled"
  | "Approved"
  | "Pass"
  | "Reject"
  | "No-show"
  | "Retake"
  | "Appeal";

const ALLOWED: Record<string, InterviewStatus[]> = {
  Pending: ["Scheduled", "Approved", "Pass", "Reject", "No-show"],
  Scheduled: ["Approved", "Pass", "Reject", "No-show"],
  "No-show": ["Retake", "Scheduled", "Reject"],
  Reject: ["Appeal", "Retake"],
  Appeal: ["Approved", "Reject", "Scheduled", "Retake"],
  Retake: ["Scheduled", "Approved", "Pass", "Reject", "No-show"],
  Approved: [],
  Pass: [],
};

export function canTransitionInterviewStatus(from: string, to: string): boolean {
  if (from === to) return true;
  const allowed = ALLOWED[from];
  if (!allowed) return true; // unknown legacy status: don't block
  return allowed.includes(to as InterviewStatus);
}

export function normalizeInterviewStatus(value: string): string {
  const raw = String(value || "").trim();
  const lower = raw.toLowerCase();
  if (lower === "no show" || lower === "noshow" || lower === "no-show") return "No-show";
  if (lower === "pass" || lower === "approved") return raw === "Approved" ? "Approved" : "Pass";
  if (lower === "reject" || lower === "rejected") return "Reject";
  if (lower === "pending") return "Pending";
  if (lower === "scheduled") return "Scheduled";
  if (lower === "retake") return "Retake";
  if (lower === "appeal") return "Appeal";
  return raw;
}
