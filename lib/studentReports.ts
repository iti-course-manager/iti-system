/**
 * Reports & Analytics (P8/P6 scope) — pure group calculations.
 *
 * Acceptance rate per group = share of applicants whose Interview status is
 * Pass / Approved. Performance per group = Final Status breakdown
 * (passed / failed / pending) + pass rate. Group key per dimension;
 * blank groups labeled "Unknown". Case-insensitive. Rates are percent
 * rounded to 2dp. Bonus never affects these reports.
 */

import type { CareerApplication } from "@/lib/studentCareer";

export type ReportDimension = "university" | "college" | "faculty" | "course";

export const REPORT_DIMENSIONS: ReportDimension[] = ["university", "college", "faculty", "course"];

const ACCEPTED_INTERVIEW = new Set(["pass", "approved"]);
const PASSED_FINAL = new Set(["pass", "passed", "succeeded"]);
const FAILED_FINAL = new Set(["disqualified", "fail", "failed", "reject", "rejected"]);

export type GroupRate = {
  group: string;
  total: number;
  accepted: number;
  /** Percent 0-100, 2dp. */
  rate: number;
};

export type GroupPerformance = {
  group: string;
  total: number;
  passed: number;
  failed: number;
  pending: number;
  /** Percent passed, 0-100, 2dp. */
  rate: number;
};

function pct(num: number, den: number): number {
  if (den <= 0) return 0;
  return Math.round((num / den) * 100 * 100) / 100;
}

function keyFor(a: CareerApplication, dimension: ReportDimension): string {
  const field =
    dimension === "course" ? a.course
      : dimension === "faculty" ? a.faculty
        : a.university; // university + college alias
  const k = String(field ?? "").trim();
  return k === "" ? "Unknown" : k;
}

export function acceptanceRateBy(applications: CareerApplication[], dimension: ReportDimension): GroupRate[] {
  const groups = new Map<string, { label: string; total: number; accepted: number }>();
  for (const a of applications) {
    const label = keyFor(a, dimension);
    const key = label.toLowerCase();
    const g = groups.get(key) ?? { label, total: 0, accepted: 0 };
    g.total++;
    if (ACCEPTED_INTERVIEW.has(String(a.interviewStatus ?? "").trim().toLowerCase())) g.accepted++;
    groups.set(key, g);
  }
  return [...groups.values()]
    .map((v) => ({ group: v.label, total: v.total, accepted: v.accepted, rate: pct(v.accepted, v.total) }))
    .sort((a, b) => a.group.localeCompare(b.group));
}

export function performanceBreakdown(applications: CareerApplication[], dimension: ReportDimension): GroupPerformance[] {
  const groups = new Map<string, { label: string; total: number; passed: number; failed: number; pending: number }>();
  for (const a of applications) {
    const label = keyFor(a, dimension);
    const key = label.toLowerCase();
    const g = groups.get(key) ?? { label, total: 0, passed: 0, failed: 0, pending: 0 };
    g.total++;
    const s = String(a.finalStatus ?? "").trim().toLowerCase();
    if (PASSED_FINAL.has(s)) g.passed++;
    else if (FAILED_FINAL.has(s)) g.failed++;
    else g.pending++;
    groups.set(key, g);
  }
  return [...groups.values()]
    .map((v) => ({ group: v.label, total: v.total, passed: v.passed, failed: v.failed, pending: v.pending, rate: pct(v.passed, v.total) }))
    .sort((a, b) => a.group.localeCompare(b.group));
}
