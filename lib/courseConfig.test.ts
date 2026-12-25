import { describe, expect, it } from "vitest";
import {
  DEFAULT_COURSE_CONFIG,
  courseConfigKey,
  findCourseConfig,
  isInterviewRequired,
  parseCourseConfigRow,
  validateCourseConfig,
  type CourseConfig,
} from "@/lib/courseConfig";

describe("DEFAULT_COURSE_CONFIG", () => {
  it("preserves default values", () => {
    expect(DEFAULT_COURSE_CONFIG).toEqual({
      course: "",
      displayName: "",
      interviewRequired: false,
      assessmentMode: "manual_grading",
      active: true,
      createdAt: "",
      updatedAt: "",
    });
  });
});

describe("validateCourseConfig", () => {
  const good: CourseConfig = { ...DEFAULT_COURSE_CONFIG, course: "Python L1", displayName: "Python Level 1" };

  it("accepts a full valid course config", () => {
    expect(validateCourseConfig(good).valid).toBe(true);
  });

  it("rejects non-object input", () => {
    expect(validateCourseConfig(null).valid).toBe(false);
    expect(validateCourseConfig("x").valid).toBe(false);
    expect(validateCourseConfig([1]).valid).toBe(false);
  });

  it("rejects missing course name", () => {
    expect(validateCourseConfig({ ...good, course: "" }).valid).toBe(false);
    expect(validateCourseConfig({ ...good, course: "   " }).valid).toBe(false);
  });

  it("derives displayName from course when missing", () => {
    const result = validateCourseConfig({ ...good, displayName: "" });
    expect(result.valid).toBe(true);
    if (!result.valid) throw new Error("expected valid");
    expect(result.config.displayName).toBe("Python L1");
  });

  it("normalizes interviewRequired and active booleans", () => {
    const result = validateCourseConfig({ ...good, interviewRequired: "TRUE", active: "false" });
    expect(result.valid).toBe(true);
    if (!result.valid) throw new Error("expected valid");
    expect(result.config.interviewRequired).toBe(true);
    expect(result.config.active).toBe(false);
  });
});

describe("parseCourseConfigRow", () => {
  it("parses a full legacy row (no assessment mode column)", () => {
    const row = ["Python L1", "Python Level 1", "TRUE", "TRUE", "2026-01-01", "2026-01-02"];
    const parsed = parseCourseConfigRow(row);
    expect(parsed).toEqual({
      course: "Python L1",
      displayName: "Python Level 1",
      interviewRequired: true,
      assessmentMode: "manual_grading",
      active: true,
      createdAt: "2026-01-01",
      updatedAt: "2026-01-02",
    });
  });

  it("parses a row with assessment mode column", () => {
    const row = ["Python L1", "Python Level 1", "TRUE", "exam", "TRUE", "2026-01-01", "2026-01-02"];
    const parsed = parseCourseConfigRow(row);
    expect(parsed).toEqual({
      course: "Python L1",
      displayName: "Python Level 1",
      interviewRequired: true,
      assessmentMode: "exam",
      active: true,
      createdAt: "2026-01-01",
      updatedAt: "2026-01-02",
    });
  });

  it("returns null for empty course", () => {
    expect(parseCourseConfigRow(["", "x", "TRUE", "TRUE", "", ""])).toBeNull();
  });

  it("defaults missing boolean fields", () => {
    const parsed = parseCourseConfigRow(["SQL", "SQL Basics", "", "", "", ""]);
    expect(parsed).toEqual({
      course: "SQL",
      displayName: "SQL Basics",
      interviewRequired: false,
      assessmentMode: "manual_grading",
      active: true,
      createdAt: "",
      updatedAt: "",
    });
  });
});

describe("course interview policy", () => {
  const configs: CourseConfig[] = [
    { ...DEFAULT_COURSE_CONFIG, course: "Python  L1", interviewRequired: false },
    { ...DEFAULT_COURSE_CONFIG, course: "Front-End", interviewRequired: true },
  ];

  it("normalizes course keys for matching", () => {
    expect(courseConfigKey("  Python   L1 ")).toBe(courseConfigKey("python l1"));
  });

  it("finds configs case/whitespace-insensitively", () => {
    expect(findCourseConfig(configs, "python l1")?.course).toBe("Python  L1");
    expect(findCourseConfig(configs, "Unknown Course")).toBeNull();
    expect(findCourseConfig(configs, "")).toBeNull();
  });

  it("auto-accepts only when an explicit config says the interview is not required", () => {
    expect(isInterviewRequired(configs, "python l1")).toBe(false);
    expect(isInterviewRequired(configs, "Front-End")).toBe(true);
    // Unconfigured courses keep the interview gate (previous behavior).
    expect(isInterviewRequired(configs, "Data Science")).toBe(true);
    expect(isInterviewRequired([], "Python L1")).toBe(true);
  });
});
