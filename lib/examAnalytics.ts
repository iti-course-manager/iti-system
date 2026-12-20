/**
 * Pure exam/certificate analytics (import-clean, no Sheets/React).
 * Used by admin dashboard to summarize attempt outcomes and certificate volume.
 */

export type ExamAttemptLike = {
  quizId: string;
  version: number;
  course: string;
  status: string;
  gradedAt?: string;
  score: number;
  maxScore: number;
  passMark: number;
  passed: boolean;
};

export type CertificateLike = {
  course: string;
  status: string;
};

export type ExamAnalyticsRow = {
  key: string;
  course: string;
  variant: string;
  attempts: number;
  passRate: number; // 0-100
  averageScore: number; // 0-100 percentage of maxScore
};

export type CertificateAnalyticsRow = {
  course: string;
  issued: number;
  revoked: number;
};

const COUNTED_STATUSES = new Set(["submitted", "graded"]);

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function computeExamAnalytics(attempts: ExamAttemptLike[]): ExamAnalyticsRow[] {
  const groups = new Map<string, { course: string; variant: string; attempts: number; passed: number; scorePctSum: number }>();

  for (const attempt of attempts) {
    if (!COUNTED_STATUSES.has(String(attempt.status || "").trim().toLowerCase())) continue;
    // Skip ungraded essay/practical Pending Review attempts so they aren't counted as failures.
    if (
      String(attempt.status || "").trim().toLowerCase() === "submitted" &&
      attempt.gradedAt === "" &&
      !attempt.passed
    ) {
      continue;
    }
    const course = String(attempt.course || "").trim() || "Unknown course";
    const version = Number(attempt.version);
    const variant = Number.isFinite(version) && version > 0 ? `v${version}` : "v?";
    const key = `${course}__${variant}`;
    const current = groups.get(key) ?? { course, variant, attempts: 0, passed: 0, scorePctSum: 0 };
    current.attempts += 1;
    if (attempt.passed) current.passed += 1;
    const max = Number(attempt.maxScore);
    const score = Number(attempt.score);
    const pct = Number.isFinite(max) && max > 0 && Number.isFinite(score) ? Math.max(0, Math.min(100, (score / max) * 100)) : 0;
    current.scorePctSum += pct;
    groups.set(key, current);
  }

  return Array.from(groups.values())
    .map((g) => ({
      key: `${g.course}__${g.variant}`,
      course: g.course,
      variant: g.variant,
      attempts: g.attempts,
      passRate: g.attempts > 0 ? round1((g.passed / g.attempts) * 100) : 0,
      averageScore: g.attempts > 0 ? round1(g.scorePctSum / g.attempts) : 0,
    }))
    .sort((a, b) => b.attempts - a.attempts || a.course.localeCompare(b.course) || a.variant.localeCompare(b.variant));
}

export function computeCertificateAnalytics(certificates: CertificateLike[]): CertificateAnalyticsRow[] {
  const groups = new Map<string, { course: string; issued: number; revoked: number }>();

  for (const cert of certificates) {
    const course = String(cert.course || "").trim() || "Unknown course";
    const current = groups.get(course) ?? { course, issued: 0, revoked: 0 };
    const status = String(cert.status || "").trim().toLowerCase();
    if (status === "revoked") current.revoked += 1;
    else if (status === "issued") current.issued += 1;
    groups.set(course, current);
  }

  return Array.from(groups.values()).sort((a, b) => (b.issued + b.revoked) - (a.issued + a.revoked) || a.course.localeCompare(b.course));
}
