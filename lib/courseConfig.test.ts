import { describe, expect, it } from "vitest";
import { DEFAULT_COURSE_CONFIG, parseCourseConfigRow, validateCourseConfig, type CourseConfig } from "@/lib/courseConfig";

describe("DEFAULT_COURSE_CONFIG", () => {
  it("preserves default values", () => {
    expect(DEFAULT_COURSE_CONFIG).toEqual({
      course: "",
      displayName: "",
      interviewRequired: false,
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
  it("parses a full row", () => {
    const row = ["Python L1", "Python Level 1", "TRUE", "TRUE", "2026-01-01", "2026-01-02"];
    const parsed = parseCourseConfigRow(row);
    expect(parsed).toEqual({
      course: "Python L1",
      displayName: "Python Level 1",
      interviewRequired: true,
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
      active: true,
      createdAt: "",
      updatedAt: "",
    });
  });
});
