import { describe, expect, it } from "vitest";
import {
  highestNumberedIndex,
  maxColumnNumber,
  nextQuizName,
  numberedColumns,
  quizCount,
  taskInsertIndex,
} from "@/lib/classroomStructure";

// Strict 14 + dynamic block incl. dynamic Quiz N (display-only) + permanent grades
const strictWithQuiz = () => {
  const base = Array.from({ length: 14 }, (_, i) => `col${i}`);
  return [...base, "Day 1", "Task 1", "Quiz 1", "Quiz 2", "Bonus", "Project", "Quiz"].map((h) =>
    h.toLowerCase().trim(),
  );
};

describe("dynamic Quiz columns", () => {
  it("finds strict Quiz N numbered columns, not permanent Quiz", () => {
    expect(numberedColumns(strictWithQuiz(), "quiz")).toEqual([
      { index: 16, num: 1 },
      { index: 17, num: 2 },
    ]);
    expect(maxColumnNumber(numberedColumns(strictWithQuiz(), "quiz"))).toBe(2);
  });

  it("does not count permanent Quiz / Quiz Grade / Exam as numbered", () => {
    const headers = ["quiz", "quiz grade", "exam", "quiz x", "quiz 3"].map((h) => h.toLowerCase().trim());
    expect(numberedColumns(headers, "quiz")).toEqual([{ index: 4, num: 3 }]);
  });

  it("quizCount counts dynamic Quiz N only", () => {
    expect(quizCount(strictWithQuiz())).toBe(2);
    expect(quizCount(strictWithQuiz().filter((h) => !/^quiz \d+$/.test(h)))).toBe(0);
  });

  it("nextQuizName = max + 1", () => {
    expect(nextQuizName(strictWithQuiz())).toBe("Quiz 3");
    expect(nextQuizName(strictWithQuiz().filter((h) => !/^quiz \d+$/.test(h)))).toBe("Quiz 1");
  });

  it("highestNumberedIndex targets the highest Quiz N", () => {
    expect(highestNumberedIndex(strictWithQuiz(), "quiz")).toBe(17);
    expect(highestNumberedIndex([], "quiz")).toBe(-1);
  });

  it("dynamic Quiz N never becomes the permanent insert anchor for tasks", () => {
    // Quiz N sits inside the dynamic block; a new Task appends at end-of-tasks
    // (right after Task 1), NOT anchored on Quiz N, NOT after permanent Bonus.
    const at = taskInsertIndex(strictWithQuiz(), 14, 1, 1);
    expect(strictWithQuiz()[at - 1]).toBe("task 1"); // lands right after last task
    expect(at).toBe(16); // not 17/18 (Quiz N / Bonus positions)
  });

  it("dynamic Quiz N is not counted as a Task", () => {
    const headers = strictWithQuiz();
    expect(numberedColumns(headers, "task").map((c) => c.num)).toEqual([1]);
  });
});
