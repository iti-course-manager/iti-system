import { describe, expect, it } from "vitest";
import { parseTabTitle, stripCacheNamespace, isSystemTab } from "@/lib/googleSheets";

describe("stripCacheNamespace", () => {
  it("strips the spreadsheet prefix so invalidation can match", () => {
    expect(stripCacheNamespace("sheetId123::'test1'!A:Z")).toBe("'test1'!A:Z");
    expect(parseTabTitle(stripCacheNamespace("sheetId123::'test1'!A:Z"))).toBe("test1");
  });

  it("leaves legacy un-namespaced keys untouched", () => {
    expect(stripCacheNamespace("'test1'!A:Z")).toBe("'test1'!A:Z");
    expect(stripCacheNamespace("plain")).toBe("plain");
  });
});

describe("isSystemTab", () => {
  it("recognizes existing system tabs", () => {
    expect(isSystemTab("SystemUsers")).toBe(true);
    expect(isSystemTab("InterviewAssignments")).toBe(true);
    expect(isSystemTab("RoundSettings")).toBe(true);
  });

  it("recognizes new P1 settings tabs as system tabs", () => {
    expect(isSystemTab("Courses")).toBe(true);
    expect(isSystemTab("QuizDefinitions")).toBe(true);
    expect(isSystemTab("QuizSections")).toBe(true);
    expect(isSystemTab("QuizQuestions")).toBe(true);
    expect(isSystemTab("QuizVariants")).toBe(true);
    expect(isSystemTab("CourseQuizzes")).toBe(true);
    expect(isSystemTab("ExamAttempts")).toBe(true);
    expect(isSystemTab("Certificates")).toBe(true);
  });

  it("does not treat ordinary round tabs as system tabs", () => {
    expect(isSystemTab("test1")).toBe(false);
    expect(isSystemTab("Round R1")).toBe(false);
  });
});
