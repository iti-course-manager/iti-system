import { describe, expect, it } from "vitest";
import { matchesInterviewFilters } from "@/lib/interviewFilter";

const BASE_STUDENT = {
  course: "Introduction to Programming Using Python (Level 2)",
  university: "Port Said University",
  faculty: "Computer and Informatics",
  timestamp: "05/06/2026",
};

const OPEN_FILTERS = {
  course: "All",
  university: "All",
  faculty: "All",
  startDate: "",
  endDate: "",
};

describe("matchesInterviewFilters", () => {
  it("passes everything when all filters are open", () => {
    expect(matchesInterviewFilters(BASE_STUDENT, OPEN_FILTERS)).toBe(true);
  });

  it("matches courses fuzzily in both directions", () => {
    // "Level 2" is a substring of the full course name; "lvl" is NOT
    // normalized by the matcher, so an abbreviation like "python lvl 2"
    // correctly fails to match (pinned production behavior).
    expect(
      matchesInterviewFilters(BASE_STUDENT, { ...OPEN_FILTERS, course: "Level 2" }),
    ).toBe(true);
    expect(
      matchesInterviewFilters(BASE_STUDENT, { ...OPEN_FILTERS, course: "python lvl 2" }),
    ).toBe(false);
    expect(
      matchesInterviewFilters(BASE_STUDENT, { ...OPEN_FILTERS, course: "Mechanical Engineering" }),
    ).toBe(false);
  });

  it("matches universities fuzzily", () => {
    expect(
      matchesInterviewFilters(BASE_STUDENT, { ...OPEN_FILTERS, university: "port said" }),
    ).toBe(true);
    expect(
      matchesInterviewFilters(BASE_STUDENT, { ...OPEN_FILTERS, university: "Cairo University" }),
    ).toBe(false);
  });

  it("matches faculties through Arabic/English aliases", () => {
    const lawStudent = { ...BASE_STUDENT, faculty: "كلية الحقوق" };
    expect(matchesInterviewFilters(lawStudent, { ...OPEN_FILTERS, faculty: "Law" })).toBe(true);

    const engStudent = { ...BASE_STUDENT, faculty: "Faculty of Engineering" };
    expect(matchesInterviewFilters(engStudent, { ...OPEN_FILTERS, faculty: "هندسة" })).toBe(true);

    const compStudent = { ...BASE_STUDENT, faculty: "حاسبات ومعلومات" };
    expect(matchesInterviewFilters(compStudent, { ...OPEN_FILTERS, faculty: "computer" })).toBe(true);

    expect(
      matchesInterviewFilters(BASE_STUDENT, { ...OPEN_FILTERS, faculty: "Medicine" }),
    ).toBe(false);
  });

  it("treats empty university/faculty as wildcards (assignment scope)", () => {
    const filters = {
      ...OPEN_FILTERS,
      course: "Introduction to Programming Using Python (Level 2)",
      university: "",
      faculty: "",
    };
    expect(matchesInterviewFilters(BASE_STUDENT, filters)).toBe(true);
  });

  it("filters by DD/MM/YYYY date range inclusively", () => {
    // Student timestamp: 05/06/2026 (5 June, NOT May 6)
    expect(
      matchesInterviewFilters(BASE_STUDENT, {
        ...OPEN_FILTERS,
        startDate: "02/05/2026",
        endDate: "08/06/2026",
      }),
    ).toBe(true);
    expect(
      matchesInterviewFilters(BASE_STUDENT, { ...OPEN_FILTERS, startDate: "06/06/2026" }),
    ).toBe(false);
    expect(
      matchesInterviewFilters(BASE_STUDENT, { ...OPEN_FILTERS, endDate: "04/06/2026" }),
    ).toBe(false);
    // Boundary days are inclusive
    expect(
      matchesInterviewFilters(BASE_STUDENT, {
        ...OPEN_FILTERS,
        startDate: "05/06/2026",
        endDate: "05/06/2026",
      }),
    ).toBe(true);
  });

  it("lets unparseable timestamps through (fail-open)", () => {
    const weird = { ...BASE_STUDENT, timestamp: "not a date" };
    expect(
      matchesInterviewFilters(weird, { ...OPEN_FILTERS, startDate: "01/01/2026" }),
    ).toBe(true);
  });

  it("treats empty arrays and All-only arrays as wildcards", () => {
    expect(
      matchesInterviewFilters(BASE_STUDENT, { ...OPEN_FILTERS, course: [], university: [], faculty: [] }),
    ).toBe(true);
    expect(
      matchesInterviewFilters(BASE_STUDENT, { ...OPEN_FILTERS, course: ["All"] }),
    ).toBe(true);
    expect(
      matchesInterviewFilters(BASE_STUDENT, { ...OPEN_FILTERS, university: ["All Universities"] }),
    ).toBe(true);
  });

  it("OR-matches within a multi-select dimension", () => {
    // Student is Port Said University / Computer and Informatics.
    expect(
      matchesInterviewFilters(BASE_STUDENT, {
        ...OPEN_FILTERS,
        university: ["Cairo University", "Port Said University"],
      }),
    ).toBe(true);
    expect(
      matchesInterviewFilters(BASE_STUDENT, {
        ...OPEN_FILTERS,
        university: ["Cairo University", "Alexandria University"],
      }),
    ).toBe(false);
    expect(
      matchesInterviewFilters(BASE_STUDENT, {
        ...OPEN_FILTERS,
        faculty: ["Medicine", "Computer and Informatics"],
      }),
    ).toBe(true);
    expect(
      matchesInterviewFilters(BASE_STUDENT, {
        ...OPEN_FILTERS,
        course: ["Mechanical Engineering", "Level 2"],
      }),
    ).toBe(true);
  });

  it("ANDs across dimensions while ORing within them", () => {
    expect(
      matchesInterviewFilters(BASE_STUDENT, {
        ...OPEN_FILTERS,
        course: ["Level 2", "Mechanical Engineering"],
        university: ["Port Said University"],
        faculty: ["Medicine"],
      }),
    ).toBe(false);
    expect(
      matchesInterviewFilters(BASE_STUDENT, {
        ...OPEN_FILTERS,
        course: ["Level 2", "Mechanical Engineering"],
        university: ["Port Said University", "Cairo University"],
        faculty: ["All Faculties"],
      }),
    ).toBe(true);
  });

  it("mixes single strings and arrays", () => {
    expect(
      matchesInterviewFilters(BASE_STUDENT, {
        ...OPEN_FILTERS,
        course: "Level 2",
        university: ["Cairo University", "Port Said University"],
      }),
    ).toBe(true);
  });

  it("does not allow empty student fields to match active filters", () => {
    const blankStudent = {
      course: "",
      university: "",
      faculty: "",
      timestamp: "05/06/2026 10:00:00",
    };
    expect(
      matchesInterviewFilters(blankStudent, { ...OPEN_FILTERS, course: "Python" }),
    ).toBe(false);
    expect(
      matchesInterviewFilters(blankStudent, { ...OPEN_FILTERS, university: "Cairo University" }),
    ).toBe(false);
    expect(
      matchesInterviewFilters(blankStudent, { ...OPEN_FILTERS, faculty: "Engineering" }),
    ).toBe(false);
  });

  it("treats whitespace-only filters as inactive wildcards", () => {
    expect(
      matchesInterviewFilters(BASE_STUDENT, {
        ...OPEN_FILTERS,
        course: "   ",
        university: ["   ", "  "],
        faculty: " All ",
      }),
    ).toBe(true);
  });
});
