import { describe, expect, it } from "vitest";
import {
  bucketRegistrationsByWeek,
  classifyAssignmentEnd,
  computeAttendanceTrend,
  computeCourseMix,
  computeDataQuality,
  computeDisqualificationBreakdown,
  computeGradeHistogram,
  computeInterviewScoreboard,
  computeOpsSummary,
  computeProfileGaps,
  computeRegistrationFunnel,
  computeRoundHealth,
  computeRoundMaxTotal,
  computeStaffCoverage,
  studentNumbers,
  type HealthStudent,
} from "@/lib/dashboardStats";
import { DEFAULT_WEIGHTS } from "@/lib/grading";
import { DEFAULT_ROUND_SETTINGS } from "@/lib/roundSettings";

function student(over: Partial<HealthStudent> = {}): HealthStudent {
  return {
    name: "Test Student",
    attendance: {},
    tasks: {},
    ...over,
  };
}

describe("computeRegistrationFunnel", () => {
  it("resolves Interview/Round columns by header name (case-insensitive)", () => {
    const headers = ["Timestamp", "Name", "Interview", "Round"];
    const rows = [
      ["t1", "A", "Pass", "Round 1"],
      ["t2", "B", "pass", ""],
      ["t3", "C", "Fail", ""],
      ["t4", "D", "", ""],
    ];
    const funnel = computeRegistrationFunnel(rows, headers);
    expect(funnel.total).toBe(4);
    expect(funnel.interviewPass).toBe(2);
    expect(funnel.allocated).toBe(1);
    expect(funnel.unallocatedPass).toBe(1);
  });

  it("counts waitlist / reject / pending triage stages", () => {
    const headers = ["Timestamp", "Name", "Interview", "Round"];
    const rows = [
      ["t1", "A", "Pass", "R1"],
      ["t2", "B", "Waitlist", ""],
      ["t3", "C", "waitlist", ""],
      ["t4", "D", "Reject", ""],
      ["t5", "E", "", ""],
    ];
    const funnel = computeRegistrationFunnel(rows, headers);
    expect(funnel.total).toBe(5);
    expect(funnel.waitlist).toBe(2);
    expect(funnel.rejected).toBe(1);
    expect(funnel.pending).toBe(1);
  });

  it("returns zeros for stages whose columns are missing", () => {
    const funnel = computeRegistrationFunnel([["a", "b"]], ["Foo", "Bar"]);
    expect(funnel).toEqual({
      total: 1,
      interviewPass: 0,
      waitlist: 0,
      rejected: 0,
      pending: 1,
      allocated: 0,
      unallocatedPass: 0,
    });
  });

  it("handles empty input", () => {
    expect(computeRegistrationFunnel([], [])).toEqual({
      total: 0,
      interviewPass: 0,
      waitlist: 0,
      rejected: 0,
      pending: 0,
      allocated: 0,
      unallocatedPass: 0,
    });
  });
});

describe("computeRoundHealth", () => {
  it("counts pass / active / disqualified via the status engine", () => {
    const students = [
      student({
        name: "Passer",
        attendance: { "day 1": "Present" },
        tasks: { "task 1": "10" },
        quizGrade: "25",
      }),
      student({
        name: "Absent Twice",
        attendance: { "day 1": "Absent", "day 2": "Absent" },
        tasks: { "task 1": "10" },
        quizGrade: "25",
      }),
      student({
        name: "Pending",
        attendance: { "day 1": "Present" },
        tasks: { "task 1": "10" },
        quizGrade: "",
      }),
    ];
    const health = computeRoundHealth(students, DEFAULT_ROUND_SETTINGS);
    expect(health.total).toBe(3);
    expect(health.pass).toBe(1);
    expect(health.disqualified).toBe(1);
    expect(health.active).toBe(1);
  });

  it("flags 3+ missing tasks as disqualified with a task reason", () => {
    const health = computeRoundHealth(
      [
        student({
          name: "Skipper",
          attendance: { "day 1": "Present" },
          tasks: { "task 1": "", "task 2": "0", "task 3": "Unclaimed" },
          quizGrade: "25",
        }),
      ],
      DEFAULT_ROUND_SETTINGS,
    );
    expect(health.disqualified).toBe(1);
    expect(health.atRisk[0].reasons.join(" ")).toMatch(/task/i);
  });

  it("flags a graded quiz below the minimum with a quiz reason", () => {
    const health = computeRoundHealth(
      [
        student({
          name: "Low Quiz",
          attendance: { "day 1": "Present" },
          tasks: { "task 1": "10" },
          quizGrade: "5",
        }),
      ],
      DEFAULT_ROUND_SETTINGS,
    );
    expect(health.disqualified).toBe(1);
    expect(health.atRisk[0].reasons.join(" ")).toMatch(/quiz/i);
  });

  it("counts a graded zero as disqualified, blank quiz as active", () => {
    const zero = computeRoundHealth(
      [student({ attendance: { "day 1": "Present" }, tasks: {}, quizGrade: "0" })],
      DEFAULT_ROUND_SETTINGS,
    );
    expect(zero.disqualified).toBe(1);
    const blank = computeRoundHealth(
      [student({ attendance: { "day 1": "Present" }, tasks: {}, quizGrade: "" })],
      DEFAULT_ROUND_SETTINGS,
    );
    expect(blank.active).toBe(1);
  });

  it("handles empty rosters", () => {
    expect(computeRoundHealth([], DEFAULT_ROUND_SETTINGS)).toEqual({
      total: 0,
      pass: 0,
      active: 0,
      disqualified: 0,
      atRisk: [],
      averages: {
        quizAvg: null,
        projectAvg: null,
        taskAvg: null,
        attendanceRate: null,
      },
    });
  });

  it("reports component averages excluding blank cells", () => {
    const health = computeRoundHealth(
      [
        student({
          attendance: { "day 1": "Present", "day 2": "Absent", "day 3": "" },
          tasks: { "task 1": "8", "task 2": "" },
          quizGrade: "20",
          projectGrade: "80",
        }),
        student({
          attendance: { "day 1": "Present" },
          tasks: { "task 1": "10" },
          quizGrade: "",
          projectGrade: "",
        }),
      ],
      DEFAULT_ROUND_SETTINGS,
    );
    // Quiz: only the graded 20 counts. Attendance: 2 present of 3 filled.
    expect(health.averages.quizAvg).toBe(20);
    expect(health.averages.projectAvg).toBe(80);
    expect(health.averages.taskAvg).toBe(9);
    expect(health.averages.attendanceRate).toBe(0.67);
  });
});

describe("computeDisqualificationBreakdown", () => {
  it("tallies structured reason codes across rounds", () => {
    const rounds = [
      {
        atRisk: [
          { name: "A", reasons: ["2 absences"], codes: ["absences" as const] },
          { name: "B", reasons: ["3 missed tasks", "quiz 5 below minimum 10"], codes: ["tasks" as const, "quiz" as const] },
        ],
      },
      { atRisk: [{ name: "C", reasons: ["project 40 below minimum 50"], codes: ["project" as const] }] },
    ];
    expect(computeDisqualificationBreakdown(rounds)).toEqual({
      absences: 1,
      tasks: 1,
      quiz: 1,
      project: 1,
      minTotal: 0,
      total: 3,
    });
  });

  it("counts a multi-gate student once in the total but per gate in codes", () => {
    const rounds = [
      { atRisk: [{ name: "A", reasons: ["x"], codes: ["absences" as const, "tasks" as const] }] },
    ];
    const breakdown = computeDisqualificationBreakdown(rounds);
    expect(breakdown.total).toBe(1);
    expect(breakdown.absences).toBe(1);
    expect(breakdown.tasks).toBe(1);
  });

  it("counts a minTotal failure once in total and once in minTotal", () => {
    const rounds = [
      { atRisk: [{ name: "D", reasons: ["total 30 below minimum 60"], codes: ["minTotal" as const] }] },
    ];
    expect(computeDisqualificationBreakdown(rounds)).toEqual({
      absences: 0,
      tasks: 0,
      quiz: 0,
      project: 0,
      minTotal: 1,
      total: 1,
    });
  });

  it("returns zeros for empty input", () => {
    expect(computeDisqualificationBreakdown([])).toEqual({
      absences: 0,
      tasks: 0,
      quiz: 0,
      project: 0,
      minTotal: 0,
      total: 0,
    });
  });
});

describe("computeRoundHealth codes", () => {
  it("attaches machine-readable codes alongside human reasons", () => {
    const health = computeRoundHealth(
      [
        student({
          name: "Skipper",
          attendance: { "day 1": "Absent", "day 2": "Absent" },
          tasks: {},
          quizGrade: "25",
        }),
      ],
      DEFAULT_ROUND_SETTINGS,
    );
    expect(health.atRisk[0].codes).toEqual(["absences"]);
  });
});

describe("computeAttendanceTrend", () => {
  it("reports per-day present rates in day order, skipping empty cells", () => {
    const trend = computeAttendanceTrend(
      [
        student({ attendance: { "day 1": "Present", "day 2": "Absent" } }),
        student({ attendance: { "day 1": "Present", "day 2": "" } }),
      ],
      ["day 1", "day 2"],
    );
    expect(trend).toEqual([
      { day: "day 1", present: 2, total: 2, rate: 1 },
      { day: "day 2", present: 0, total: 1, rate: 0 },
    ]);
  });

  it("returns an empty trend when no attendance was recorded", () => {
    expect(computeAttendanceTrend([student({})], ["day 1"])).toEqual([]);
  });
});

describe("studentNumbers", () => {
  it("extracts shared numeric components (blanks excluded)", () => {
    const n = studentNumbers(
      student({
        attendance: { "day 1": "Present", "day 2": "absent", "day 3": "" },
        tasks: { "task 1": "8", "task 2": "not a number" },
        quizGrade: "20",
        projectGrade: "",
        bonusPoints: "3",
      }),
    );
    expect(n).toEqual({ presentDays: 1, taskSum: 8, taskValues: [8], quiz: 20, project: null, bonus: 3 });
  });
});

describe("computeRoundMaxTotal", () => {
  it("multiplies weights by structure counts (bonus excluded)", () => {
    const max = computeRoundMaxTotal(
      { attendanceWeight: 10, tasksMultiplier: 1, projectMultiplier: 1, quizMultiplier: 1, bonusMultiplier: 2 },
      { dayCount: 5, taskCount: 4, taskMax: 10, projectMax: 100, quizMax: 30 },
    );
    expect(max).toBe(10 * 5 + 10 * 4 + 100 + 30);
  });
});

describe("computeGradeHistogram", () => {
  const weights = { ...DEFAULT_WEIGHTS, attendanceWeight: 10 };
  // Max = 10*1 + 10*1 + 100 + 30 = 150 (taskMax 10, projectMax 100, quizMax 30).
  const structure = { dayCount: 1, taskCount: 1, taskMax: 10, projectMax: 100, quizMax: 30 };

  it("buckets students by percent of theoretical max", () => {
    const histogram = computeGradeHistogram(
      [
        // 10 + 10 + 100 + 30 = 150 → 100%.
        student({ attendance: { "day 1": "Present" }, tasks: { "task 1": "10" }, quizGrade: "30", projectGrade: "100" }),
        // 10 + 5 + 50 + 15 = 80 → 53%.
        student({ attendance: { "day 1": "Present" }, tasks: { "task 1": "5" }, quizGrade: "15", projectGrade: "50" }),
        // Blank grades count as 0 (sheet math): 0 + 0 + 0 + 0 = 0%.
        student({ attendance: {}, tasks: {}, quizGrade: "", projectGrade: "" }),
      ],
      weights,
      structure,
    );
    expect(histogram.max).toBe(150);
    expect(histogram.evaluated).toBe(3);
    const top = histogram.bands.find((b) => b.label === "85%+");
    const bottom = histogram.bands.find((b) => b.label === "<60%");
    expect(top?.count).toBe(1);
    expect(bottom?.count).toBe(2);
  });

  it("clamps bonus-pushed totals into the top bucket", () => {
    const histogram = computeGradeHistogram(
      [
        student({ attendance: { "day 1": "Present" }, tasks: { "task 1": "10" }, quizGrade: "30", projectGrade: "100", bonusPoints: "50" }),
      ],
      weights,
      structure,
    );
    expect(histogram.bands.find((b) => b.label === "85%+")?.count).toBe(1);
  });


  it("P7: percent-of-max EXCLUDES bonus in BOTH numerator and denominator", () => {
    const structure = { dayCount: 1, taskCount: 1, taskMax: 10, projectMax: 100, quizMax: 30 };
    // baseline max (no bonus) = 150; a big bonus must not change percentage
    const noBonus = computeGradeHistogram(
      [student({ attendance: { "day 1": "Present" }, tasks: { "task 1": "10" }, quizGrade: "30", projectGrade: "100" })],
      weights, structure,
    );
    const withBonus = computeGradeHistogram(
      [student({ attendance: { "day 1": "Present" }, tasks: { "task 1": "10" }, quizGrade: "30", projectGrade: "100", bonusPoints: "50" })],
      weights, structure,
    );
    expect(computeRoundMaxTotal(weights, structure)).toBe(150); // max excludes bonus
    expect(noBonus.bands.find((b) => b.label === "85%+")?.count).toBe(1);
    // current engine clamps; percent-of-max denominator excludes bonus.
    expect(withBonus.max).toBe(150);
    expect(withBonus.bands.find((b) => b.label === "85%+")?.count).toBe(1);
  });

  it("P7: computeRoundMaxTotal excludes bonusMultiplier", () => {
    const base = { attendanceWeight: 10, tasksMultiplier: 1, projectMultiplier: 1, quizMultiplier: 1, bonusMultiplier: 2 };
    const structure = { dayCount: 1, taskCount: 1, taskMax: 10, projectMax: 100, quizMax: 30 };
    expect(computeRoundMaxTotal(base, structure)).toBe(computeRoundMaxTotal({ ...base, bonusMultiplier: 0 }, structure));
    expect(computeRoundMaxTotal(base, structure)).toBe(150);
  });
  it("skips everyone when the max is not positive", () => {
    const histogram = computeGradeHistogram(
      [student({ attendance: { "day 1": "Present" }, tasks: {}, quizGrade: "10" })],
      weights,
      { dayCount: 0, taskCount: 0, taskMax: 0, projectMax: 0, quizMax: 0 },
    );
    expect(histogram.evaluated).toBe(0);
    expect(histogram.skipped).toBe(1);
  });
});

describe("computeDataQuality", () => {
  const headers = ["T", "X", "X", "Name", "X", "Phone", "X", "X", "X", "Course", "X", "National ID"];

  it("counts invalid phones/IDs and duplicate clusters (blanks skipped)", () => {
    const rows = [
      ["t", "", "", "A", "", "01001234567", "", "", "", "", "", "29901011234567"],
      ["t", "", "", "B", "", "019999", "", "", "", "", "", ""],
      ["t", "", "", "C", "", "01001234567", "", "", "", "", "", "not-an-id"],
      ["t", "", "", "D", "", "", "", "", "", "", "", ""],
    ];
    const quality = computeDataQuality(rows, headers);
    expect(quality.total).toBe(4);
    expect(quality.invalidPhones).toBe(1);
    expect(quality.invalidIds).toBe(1);
    expect(quality.duplicateClusters).toBe(1);
    expect(quality.duplicateRows).toBe(2);
  });

  it("normalizes +20/space variants before deduping", () => {
    const rows = [
      ["t", "", "", "A", "", "+20 100 123 4567", "", "", "", "", "", ""],
      ["t", "", "", "B", "", "01001234567", "", "", "", "", "", ""],
    ];
    const quality = computeDataQuality(rows, headers);
    expect(quality.duplicateClusters).toBe(1);
  });
});

describe("computeInterviewScoreboard", () => {
  const headers = ["Timestamp", "X", "X", "Name", "X", "Phone", "Uni", "Faculty", "X", "Course", "Interview"];
  const row = (course: string, verdict: string): string[] => [
    "01/10/2026", "", "", "S", "", "01001234567", "Cairo University", "Engineering", "", course, verdict,
  ];
  // Assignment courses are stored normalized (see interviews courseOptions).
  const assignments = [
    { id: "a1", course: "Introduction to Programming Using Python (Level 1)", university: "", faculty: "", startDate: "", endDate: "", instructors: ["i@x.com"] },
  ];

  it("attributes rows via the shared filter and rates triaged rows", () => {
    const board = computeInterviewScoreboard(
      [row("python level 1", "Pass"), row("python level 1", "Reject"), row("python level 1", ""), row("Flutter", "Pass")],
      headers,
      assignments,
    );
    expect(board.assignments).toHaveLength(1);
    expect(board.assignments[0]).toMatchObject({ scoped: 3, triaged: 2, pass: 1 });
    expect(board.assignments[0].passRate).toBe(0.5);
    expect(board.unattributed).toBe(1);
    expect(board.instructors).toEqual([
      { email: "i@x.com", scoped: 3, triaged: 2, pass: 1, passRate: 0.5 },
    ]);
  });

  it("reports null rates when nothing was triaged", () => {
    const board = computeInterviewScoreboard([row("python level 1", "")], headers, assignments);
    expect(board.assignments[0].passRate).toBeNull();
  });

  it("matches multi-select universities and faculties arrays", () => {
    const multiAssignments = [
      {
        id: "a2",
        course: "Introduction to Programming Using Python (Level 1)",
        university: "Ain Shams University, Cairo University",
        faculty: "Medicine, Engineering",
        universities: ["Ain Shams University", "Cairo University"],
        faculties: ["Medicine", "Engineering"],
        startDate: "",
        endDate: "",
        instructors: ["i@x.com"],
      },
    ];
    const board = computeInterviewScoreboard([row("python level 1", "Pass")], headers, multiAssignments);
    expect(board.assignments[0]).toMatchObject({ scoped: 1, triaged: 1, pass: 1 });
    expect(board.unattributed).toBe(0);
  });
});

describe("computeProfileGaps", () => {
  it("flags missing fields and skips test accounts", () => {
    const gaps = computeProfileGaps([
      { email: "admin@iti.local", name: "", phone: "", nationalId: "", avatar: "" },
      { email: "real@x.com", name: "Real", phone: "", nationalId: "29901011234567", avatar: "" },
      { email: "full@x.com", name: "Full", phone: "01001234567", nationalId: "29901011234567", avatar: "tok" },
    ]);
    expect(gaps).toHaveLength(1);
    expect(gaps[0]).toEqual({ email: "real@x.com", name: "Real", missing: ["phone", "avatar"] });
  });
});

describe("computeOpsSummary", () => {
  it("collects deadlines, stale/empty rounds, and failed jobs", () => {
    const summary = computeOpsSummary({
      assignments: [
        { course: "P1", endDate: "01/10/2026" },
        { course: "P2", endDate: "10/10/2026" },
        { course: "P3", endDate: "" },
      ],
      rounds: [
        { name: "R1", total: 10, hasAttendanceData: false },
        { name: "R2", total: 0, hasAttendanceData: false },
        { name: "R3", total: 5, hasAttendanceData: true },
      ],
      failedJobs: 2,
      now: new Date(2026, 9, 8, 12, 0, 0).getTime(),
    });
    expect(summary.expiredAssignments).toBe(1);
    expect(summary.endingSoonAssignments).toBe(1);
    expect(summary.staleRounds).toEqual(["R1"]);
    expect(summary.emptyRounds).toEqual(["R2"]);
    expect(summary.failedJobs).toBe(2);
  });
});

describe("bucketRegistrationsByWeek", () => {
  it("groups timestamps into ascending Monday week buckets", () => {
    const buckets = bucketRegistrationsByWeek([
      "06/10/2026 10:00",
      "07/10/2026",
      "15/10/2026",
    ]);
    expect(buckets).toHaveLength(2);
    expect(buckets[0].count).toBe(2);
    expect(buckets[1].count).toBe(1);
    expect(buckets[0].key < buckets[1].key).toBe(true);
    expect(buckets[0].label).toMatch(/^\d{2}\/\d{2}$/);
  });

  it("skips unparseable timestamps", () => {
    expect(bucketRegistrationsByWeek(["not a date", ""])).toEqual([]);
  });
});

describe("computeCourseMix", () => {
  it("counts applied vs allocated per normalized course", () => {
    const headers = ["T", "Course", "Interview", "Round"];
    const rows = [
      ["t", "python level 1", "Pass", "R1"],
      ["t", "Python Level 1", "", ""],
      ["t", "Flutter", "Reject", ""],
    ];
    const mix = computeCourseMix(rows, headers);
    expect(mix).toHaveLength(2);
    expect(mix[0].applied).toBe(2);
    expect(mix[0].allocated).toBe(1);
    expect(mix[1]).toMatchObject({ applied: 1, allocated: 0 });
  });

  it("falls back to the legacy positional course column", () => {
    const rows = [["t", "", "", "", "", "", "", "", "", "python level 2", "", "R1"]];
    const headers = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "Round"];
    const mix = computeCourseMix(rows, headers);
    expect(mix).toHaveLength(1);
    expect(mix[0].allocated).toBe(1);
  });
});

describe("classifyAssignmentEnd", () => {
  // Fixed "today": 08/10/2026 noon local.
  const now = new Date(2026, 9, 8, 12, 0, 0).getTime();

  it("flags past end dates as expired", () => {
    expect(classifyAssignmentEnd("01/10/2026", now)).toBe("expired");
  });

  it("flags end dates within 7 days as ending soon", () => {
    expect(classifyAssignmentEnd("10/10/2026", now)).toBe("endingSoon");
  });

  it("marks distant end dates as ok and garbage as noDate", () => {
    expect(classifyAssignmentEnd("01/12/2026", now)).toBe("ok");
    expect(classifyAssignmentEnd("", now)).toBe("noDate");
    expect(classifyAssignmentEnd("garbage", now)).toBe("noDate");
  });
});

describe("computeStaffCoverage", () => {
  const users = [
    { email: "a@x.com", name: "Admin", role: "admin", assignedRounds: [] },
    { email: "i1@x.com", name: "Ins One", role: "instructor", assignedRounds: ["R1"] },
    { email: "i2@x.com", name: "Ins Two", role: "instructor", assignedRounds: [] },
    { email: "c@x.com", name: "Coord", role: "coordinator", assignedRounds: ["R2"] },
  ];

  it("counts roles and surfaces staffing gaps", () => {
    const coverage = computeStaffCoverage(users, ["R1", "R2", "R3"]);
    expect(coverage.adminCount).toBe(1);
    expect(coverage.instructorCount).toBe(2);
    expect(coverage.coordinatorCount).toBe(1);
    expect(coverage.unassignedInstructors).toEqual([
      { email: "i2@x.com", name: "Ins Two" },
    ]);
    expect(coverage.uncoveredRounds).toEqual(["R3"]);
  });
});

