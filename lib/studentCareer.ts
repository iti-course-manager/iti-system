import { parseSheetDate } from "@/lib/dates";
import { normalizeEgyptianPhone } from "@/lib/validators";

/**
 * Student 360° career assembly (pure). Joins Form_Responses_1 application
 * rows with round-tab enrollments on the normalized phone — the only key
 * every tab shares. Statuses are current-state snapshots; the sheet keeps
 * no change history, so the career is a union of rows, not a timeline of
 * edits. Application timestamps are the career's dates (round tabs carry
 * Day N labels, never calendar dates).
 */

export function normalizeCareerPhone(raw: string | undefined | null): string {
  if (!raw) return "";
  // Single phone-normalization implementation lives in validators;
  // the join only needs digits-or-empty.
  const digits = normalizeEgyptianPhone(String(raw));
  return digits === "" ? "" : digits;
}

export type CareerApplication = {
  rowNumber: number;
  timestamp: string;
  name: string;
  phone: string;
  email: string;
  nationalId: string;
  university: string;
  faculty: string;
  course: string;
  interviewStatus: string;
  round: string;
  finalStatus: string;
};

export type CareerEnrollment = {
  round: string;
  course: string;
  status: string;
  presentDays: number;
  totalDays: number;
  attendance: Record<string, string>;
  tasks: Record<string, string>;
  projectGrade: string;
  quizGrade: string;
  bonusPoints: string;
  total: string;
  finalStatus: string;
  finalized: boolean;
};

export type CareerSummary = {
  applicationCount: number;
  roundCount: number;
  interviewPasses: number;
  coursePasses: number;
};

export type StudentCareer = {
  displayName: string;
  /** Empty when the viewer may not see contact columns. */
  phone: string;
  applications: CareerApplication[];
  enrollments: CareerEnrollment[];
  summary: CareerSummary;
};

function timestampRank(ts: string): number {
  if (ts.trim() === "") return -Infinity;
  const parsed = parseSheetDate(ts);
  return parsed ? parsed.getTime() : -Infinity;
}

export function buildStudentCareer(input: {
  phone: string;
  displayName: string;
  applications: CareerApplication[];
  enrollments: CareerEnrollment[];
  canViewContact: boolean;
}): StudentCareer {
  const applications = [...input.applications].sort(
    (a, b) => timestampRank(b.timestamp) - timestampRank(a.timestamp),
  );
  const scrubbed = input.canViewContact
    ? applications
    : applications.map((a) => ({ ...a, phone: "", email: "", nationalId: "" }));
  return {
    displayName: input.displayName,
    phone: input.canViewContact ? input.phone : "",
    applications: scrubbed,
    enrollments: input.enrollments,
    summary: {
      applicationCount: applications.length,
      roundCount: input.enrollments.length,
      interviewPasses: applications.filter((a) => a.interviewStatus === "Pass").length,
      coursePasses: input.enrollments.filter((e) => e.status === "Pass").length,
    },
  };
}
