import { describe, expect, it } from "vitest";
import type { CareerApplication } from "@/lib/studentCareer";
import { acceptanceRateBy, performanceBreakdown, REPORT_DIMENSIONS } from "@/lib/studentReports";

function app(over: Partial<CareerApplication> = {}): CareerApplication {
  return {
    rowNumber: 1, timestamp: "", name: "X", phone: "", email: "", nationalId: "",
    university: "Ain Shams", faculty: "CS", course: "Python", interviewStatus: "Pass",
    round: "", finalStatus: "", ...over,
  };
}

describe("REPORT_DIMENSIONS", () => {
  it("supports university + faculty + course (college alias) + college", () => {
    expect(REPORT_DIMENSIONS).toContain("university");
    expect(REPORT_DIMENSIONS).toContain("faculty");
    expect(REPORT_DIMENSIONS).toContain("course");
    expect(REPORT_DIMENSIONS).toContain("college");
  });
});

describe("acceptanceRateBy", () => {
  const apps = [
    app({ university: "U1", course: "Python", interviewStatus: "Pass" }),
    app({ university: "U1", course: "Python", interviewStatus: "Reject" }),
    app({ university: "U1", course: "SQL", interviewStatus: "Approved" }),
    app({ university: "U2", course: "Python", interviewStatus: "Pass" }),
    app({ university: "", course: "Python", interviewStatus: "Pass" }), // blank group
  ];

  it("acceptance = Interview in {Pass, Approved}; percent-of-total per group", () => {
    const out = acceptanceRateBy(apps, "university");
    const u1 = out.find((g) => g.group === "U1");
    expect(u1).toMatchObject({ total: 3, accepted: 2, rate: 66.67 });
    const u2 = out.find((g) => g.group === "U2");
    expect(u2).toMatchObject({ total: 1, accepted: 1, rate: 100 });
  });

  it("groups by college(university alias) / university / course / faculty; blank -> Unknown; sorted", () => {
    expect(acceptanceRateBy(apps, "course").map((g) => g.group)).toEqual(["Python", "SQL"]);
    expect(acceptanceRateBy(apps, "college").map((g) => g.group)).toContain("U1");
    expect(acceptanceRateBy(apps, "university").map((g) => g.group)).toContain("U1");
    expect(acceptanceRateBy(apps, "faculty").map((g) => g.group)).toContain("CS");
    expect(acceptanceRateBy(apps, "university").map((g) => g.group)).toContain("Unknown");
  });

  it("case-insensitive status; empty -> rate 0; empty input -> []", () => {
    expect(acceptanceRateBy([app({ interviewStatus: "pass", university: "U" })], "university")[0].rate).toBe(100);
    expect(acceptanceRateBy([], "course")).toEqual([]);
    expect(acceptanceRateBy([app({ interviewStatus: "Waitlist" })], "course")[0].rate).toBe(0);
  });
});

describe("performanceBreakdown", () => {
  const apps = [
    app({ university: "U1", course: "Python", finalStatus: "Pass" }),
    app({ university: "U1", course: "Python", finalStatus: "Disqualified" }),
    app({ university: "U1", course: "SQL", finalStatus: "Fail" }),
    app({ university: "U2", course: "Python", finalStatus: "" }), // pending
  ];

  it("Pass/Fail/Pending counts + pass rate per group", () => {
    const out = performanceBreakdown(apps, "university");
    const u1 = out.find((g) => g.group === "U1");
    expect(u1).toMatchObject({ total: 3, passed: 1, failed: 2, pending: 0, rate: 33.33 });
    const u2 = out.find((g) => g.group === "U2");
    expect(u2).toMatchObject({ total: 1, passed: 0, failed: 0, pending: 1, rate: 0 });
  });

  it("by course + case-insensitive grouping + blank->Unknown + empty", () => {
    expect(performanceBreakdown(apps, "course").map((g) => g.group)).toContain("Python");
    expect(performanceBreakdown([app({ finalStatus: "pass", university: "U" })], "university")[0].passed).toBe(1);
    expect(performanceBreakdown([], "course")).toEqual([]);
    const merged = acceptanceRateBy(
      [app({ course: "Python", interviewStatus: "Pass" }), app({ course: "python", interviewStatus: "Reject" })],
      "course",
    );
    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({ total: 2, accepted: 1, rate: 50 });
  });
});
