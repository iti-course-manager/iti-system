/**
 * No-show status + waitlist promotion logic. Pure/import-clean.
 * Status transitions follow `lib/roundPolicy.ts` (owned by the logic stream).
 */

export type InterviewStatus = "Pending" | "Scheduled" | "Approved" | "Pass" | "Reject" | "No-show" | "Retake" | "Appeal";

export type NoShowEvaluation =
  | { shouldMarkNoShow: true; reason: "missed_deadline" }
  | { shouldMarkNoShow: false; reason: "already_no_show" | "not_applicable" };

export type PromotionCandidate = {
  rowNumber: number;
  name: string;
  interviewStatus: string;
  timestamp: string;
};

const TERMINAL_STATUSES = new Set(["Approved", "Pass", "No-show", "Reject"]);

const DT_RE = /^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?$/;

function parseDisplayDateTime(value: string): Date | null {
  const m = String(value).trim().match(DT_RE);
  if (!m) return null;
  const [, day, month, year, hours, minutes] = m;
  const d = new Date(
    Number(year),
    Number(month) - 1,
    Number(day),
    hours !== undefined ? Number(hours) : 0,
    minutes !== undefined ? Number(minutes) : 0,
  );
  if (!Number.isFinite(d.getTime())) return null;
  if (d.getDate() !== Number(day) || d.getMonth() !== Number(month) - 1 || d.getFullYear() !== Number(year)) {
    return null;
  }
  return d;
}

/** Evaluates whether an applicant should be marked No-show for missing the
 *  exam deadline. Terminal statuses (Approved/Pass/No-show/Reject) are never
 *  re-marked. */
export function evaluateNoShow(input: {
  interviewStatus: string;
  deadlineAt?: string | null;
  submittedAt?: string | null;
  now: string; // "DD/MM/YYYY [HH:mm]"
}): NoShowEvaluation {
  const { interviewStatus, deadlineAt, submittedAt, now } = input;
  const status = String(interviewStatus || "").trim();

  if (status === "No-show") {
    return { shouldMarkNoShow: false, reason: "already_no_show" };
  }
  if (TERMINAL_STATUSES.has(status)) {
    return { shouldMarkNoShow: false, reason: "not_applicable" };
  }

  const deadline = deadlineAt ? parseDisplayDateTime(deadlineAt) : null;
  const nowParsed = parseDisplayDateTime(now);
  if (!deadline || !nowParsed) {
    return { shouldMarkNoShow: false, reason: "not_applicable" };
  }

  // A submission on/before the deadline clears the no-show risk.
  if (submittedAt) {
    const submitted = parseDisplayDateTime(submittedAt);
    if (submitted && submitted <= deadline) {
      return { shouldMarkNoShow: false, reason: "not_applicable" };
    }
  }

  if (nowParsed > deadline) {
    return { shouldMarkNoShow: true, reason: "missed_deadline" };
  }
  return { shouldMarkNoShow: false, reason: "not_applicable" };
}

/** True when a seat is available to promote a waitlisted applicant. */
export function canPromoteToApproved(currentApproved: number, roundCapacity: number): boolean {
  const approved = Number.isFinite(currentApproved) ? currentApproved : 0;
  const capacity = Number.isFinite(roundCapacity) ? roundCapacity : 0;
  return capacity > 0 && approved < capacity;
}

/** Returns waitlist candidates sorted by timestamp ascending (earliest first).
 *  Does not mutate the input array. Only candidates whose status normalizes to
 *  "Waitlist" are included. */
export function promotionCandidates(waitlist: PromotionCandidate[]): PromotionCandidate[] {
  return [...waitlist]
    .filter((c) => String(c.interviewStatus || "").trim().toLowerCase() === "waitlist")
    .sort((a, b) => {
      const pa = parseDisplayDateTime(a.timestamp);
      const pb = parseDisplayDateTime(b.timestamp);
      if (!pa && !pb) return 0;
      if (!pa) return 1;
      if (!pb) return -1;
      return pa.getTime() - pb.getTime();
    });
}

/** Normalizes common no-show spelling variants to "No-show". Unknown values are
 *  trimmed and passed through. Empty input returns empty string. */
export function normalizeNoShowStatus(value: string): string {
  const raw = String(value || "").trim();
  if (!raw) return "";
  const lower = raw.toLowerCase();
  if (lower === "no show" || lower === "noshow" || lower === "no-show") return "No-show";
  return raw;
}
