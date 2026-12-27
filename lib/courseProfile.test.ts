import { describe, expect, it } from "vitest";
import {
  emptyCourseProfile,
  formatFileSize,
  instructorCanAccessCourse,
  isSafeHttpUrl,
  matchesMagicBytes,
  normalizeModules,
  normalizeOutcomes,
  roundMatchesCourse,
  sanitizeUploadDisplayName,
} from "@/lib/courseProfile";

describe("courseProfile", () => {
  describe("emptyCourseProfile", () => {
    it("populates defaults and falls back to course name", () => {
      const p = emptyCourseProfile("Python");
      expect(p.course).toBe("Python");
      expect(p.displayName).toBe("Python");
      expect(p.category).toBe("");
      expect(p.durationHours).toBe("");
      expect(p.description).toBe("");
      expect(p.syllabus).toBe("");
      expect(p.notes).toBe("");
      expect(p.outcomes).toEqual([]);
      expect(p.modules).toEqual([]);
      expect(p.resources).toEqual([]);
    });

    it("uses custom displayName when provided", () => {
      const p = emptyCourseProfile("python-101", "Python Programming");
      expect(p.course).toBe("python-101");
      expect(p.displayName).toBe("Python Programming");
    });
  });

  describe("roundMatchesCourse", () => {
    it("matches exact, normalized, and delimiter-bounded round names", () => {
      expect(roundMatchesCourse("Python R1", "Python")).toBe(true);
      expect(roundMatchesCourse("python-round-2", "Python")).toBe(true);
      expect(roundMatchesCourse("Python_Cohort_A", "Python")).toBe(true);
      expect(roundMatchesCourse("Cohort 1", "Python", "Python")).toBe(true);
    });

    it("rejects substring false positives for short or overlapping course names", () => {
      expect(roundMatchesCourse("Cyber Security R1", "C")).toBe(false);
      expect(roundMatchesCourse("JavaScript R1", "Java")).toBe(false);
      expect(roundMatchesCourse("Email Marketing R1", "AI")).toBe(false);
      expect(roundMatchesCourse("NoSQL R1", "SQL")).toBe(false);
    });
  });

  describe("instructorCanAccessCourse", () => {
    it("grants access when assignedRounds or interview assignments cover the course", () => {
      expect(instructorCanAccessCourse("Python", ["Python R2"], [])).toBe(true);
      expect(
        instructorCanAccessCourse("Python", [], [{ raw: "python", normalized: "Python" }]),
      ).toBe(true);
    });

    it("denies access when instructor has no matching rounds or assignments", () => {
      expect(instructorCanAccessCourse("Java", ["JavaScript R1"], [])).toBe(false);
      expect(
        instructorCanAccessCourse("Cyber Security", ["Python R1"], [{ raw: "UI/UX" }]),
      ).toBe(false);
    });
  });

  describe("upload helpers", () => {
    it("verifies magic bytes for binary formats and rejects spoofed executables", () => {
      expect(matchesMagicBytes(".pdf", Buffer.from("%PDF-1.7\n..."))).toBe(true);
      expect(matchesMagicBytes(".pdf", Buffer.from("MZ\x90\x00exe"))).toBe(false);
      expect(matchesMagicBytes(".png", Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d]))).toBe(false);
      expect(matchesMagicBytes(".png", Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe(true);
      expect(matchesMagicBytes(".docx", Buffer.from([0x50, 0x4b, 0x03, 0x04]))).toBe(true);
      expect(matchesMagicBytes(".docx", Buffer.from("<script>alert(1)</script>"))).toBe(false);
      expect(matchesMagicBytes(".txt", Buffer.from("hello\x00world"))).toBe(false);
      expect(matchesMagicBytes(".txt", Buffer.from("Syllabus line 1\n"))).toBe(true);
    });

    it("sanitizes filenames against control chars and path traversal", () => {
      expect(sanitizeUploadDisplayName("../../evil\u0000\u202E.pdf")).toBe("evil.pdf");
    });
  });

  describe("isSafeHttpUrl", () => {
    it("accepts http and https URLs", () => {
      expect(isSafeHttpUrl("https://iti.gov.eg/course")).toBe(true);
      expect(isSafeHttpUrl("  http://localhost:3000/slides  ")).toBe(true);
    });

    it("rejects unsafe or invalid URLs", () => {
      expect(isSafeHttpUrl("javascript:alert(1)")).toBe(false);
      expect(isSafeHttpUrl("data:text/html,<script>")).toBe(false);
      expect(isSafeHttpUrl("file:///etc/passwd")).toBe(false);
      expect(isSafeHttpUrl("")).toBe(false);
      expect(isSafeHttpUrl("not a url")).toBe(false);
    });
  });

  describe("formatFileSize", () => {
    it("formats bytes, kilobytes, megabytes, and empty values", () => {
      expect(formatFileSize(undefined)).toBe("");
      expect(formatFileSize(0)).toBe("");
      expect(formatFileSize(-5)).toBe("");
      expect(formatFileSize(512)).toBe("512 B");
      expect(formatFileSize(2048)).toBe("2.0 KB");
      expect(formatFileSize(1.5 * 1024 * 1024)).toBe("1.5 MB");
    });
  });
});

describe("curriculum normalization", () => {
  it("normalizes outcomes (trim/dedupe/cap)", () => {
    expect(normalizeOutcomes(["  Builds APIs ", "builds apis", "", "  ", "Tests apps"])).toEqual([
      "Builds APIs",
      "Tests apps",
    ]);
    expect(normalizeOutcomes(undefined)).toEqual([]);
    expect(normalizeOutcomes("nope")).toEqual([]);
  });

  it("normalizes modules (ids, order, sort)", () => {
    expect(
      normalizeModules([
        { title: "Second", order: 2 },
        { id: "m-1", title: " First ", order: 1 },
        { title: "" },
        { id: "m-1", title: "Dupe id module" },
      ]),
    ).toEqual([
      { id: "m-1", title: "First", order: 1 },
      { id: "mod-1", title: "Second", order: 2 },
      { id: "mod-4", title: "Dupe id module", order: 3 },
    ]);
    expect(normalizeModules(null)).toEqual([]);
  });
});
