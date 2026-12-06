import { describe, expect, it } from "vitest";
import {
  gradeExam,
  normalizeAnswerText,
  parseGradedAnswers,
  serializeGradedAnswers,
  type SubmittedAnswer,
} from "@/lib/examGrading";
import type { QuizQuestion } from "@/lib/quizBank";

function question(overrides: Partial<QuizQuestion>): QuizQuestion {
  return {
    questionId: "q1",
    courseId: "Python",
    sectionId: "s1",
    type: "mcq_single",
    category: "Basics",
    text: "Q",
    options: ["a", "b", "c"],
    blanks: [],
    correctOptionIndex: 1,
    expectedAnswer: "",
    points: 1,
    active: true,
    createdAt: "",
    updatedAt: "",
    ...overrides,
  };
}

const marks = { q1: 10, q2: 5, q3: 5, q4: 5 };

describe("gradeExam MCQ", () => {
  it("awards full marks for the correct option", () => {
    const result = gradeExam({
      questions: [question({ questionId: "q1" })],
      answers: [{ questionId: "q1", chosenIndex: 1 }],
      marksByQuestion: marks,
      passMark: 5,
    });
    expect(result.score).toBe(10);
    expect(result.passed).toBe(true);
    expect(result.graded[0].status).toBe("correct");
  });

  it("awards zero for a wrong option", () => {
    const result = gradeExam({
      questions: [question({ questionId: "q1" })],
      answers: [{ questionId: "q1", chosenIndex: 2 }],
      marksByQuestion: marks,
      passMark: 5,
    });
    expect(result.score).toBe(0);
    expect(result.passed).toBe(false);
  });

  it("treats a missing answer as unanswered", () => {
    const result = gradeExam({
      questions: [question({ questionId: "q1" })],
      answers: [],
      marksByQuestion: marks,
      passMark: 5,
    });
    expect(result.graded[0].status).toBe("unanswered");
    expect(result.maxScore).toBe(10);
  });

  it("uses the last duplicate answer", () => {
    const result = gradeExam({
      questions: [question({ questionId: "q1" })],
      answers: [
        { questionId: "q1", chosenIndex: 0 },
        { questionId: "q1", chosenIndex: 1 },
      ],
      marksByQuestion: marks,
      passMark: 5,
    });
    expect(result.score).toBe(10);
  });
});

describe("gradeExam code completion", () => {
  const q = question({
    questionId: "q2",
    type: "code_completion",
    correctOptionIndex: -1,
    blanks: [
      { blankIndex: 1, expectedAnswer: "range" },
      { blankIndex: 0, expectedAnswer: "in" },
    ],
  });

  it("matches blanks in ascending blankIndex order, case-insensitive", () => {
    const result = gradeExam({
      questions: [q],
      answers: [{ questionId: "q2", values: [" IN ", "Range"] }],
      marksByQuestion: marks,
      passMark: 5,
    });
    expect(result.score).toBe(5);
    expect(result.graded[0].status).toBe("correct");
  });

  it("is all-or-nothing when any blank is wrong", () => {
    const result = gradeExam({
      questions: [q],
      answers: [{ questionId: "q2", values: ["in", "len"] }],
      marksByQuestion: marks,
      passMark: 5,
    });
    expect(result.score).toBe(0);
  });

  it("is unresolved when the answer length differs", () => {
    const result = gradeExam({
      questions: [q],
      answers: [{ questionId: "q2", values: ["in"] }],
      marksByQuestion: marks,
      passMark: 5,
    });
    expect(result.graded[0].status).toBe("incorrect");
  });
});

describe("gradeExam output trace", () => {
  const q = question({
    questionId: "q3",
    type: "output_trace",
    correctOptionIndex: -1,
    expectedAnswer: "8 | 11",
  });

  it("ignores whitespace and case", () => {
    const result = gradeExam({
      questions: [q],
      answers: [{ questionId: "q3", text: "  8   |   11 " }],
      marksByQuestion: marks,
      passMark: 5,
    });
    expect(result.score).toBe(5);
  });

  it("rejects a different output", () => {
    const result = gradeExam({
      questions: [q],
      answers: [{ questionId: "q3", text: "8 | 12" }],
      marksByQuestion: marks,
      passMark: 5,
    });
    expect(result.score).toBe(0);
  });
});

describe("gradeExam manual types", () => {
  it("marks essay/practical for review and never auto-passes", () => {
    const result = gradeExam({
      questions: [
        question({ questionId: "q1" }),
        question({ questionId: "q4", type: "essay", correctOptionIndex: -1, expectedAnswer: "rubric" }),
      ],
      answers: [{ questionId: "q1", chosenIndex: 1 }],
      marksByQuestion: marks,
      passMark: 5,
    });
    expect(result.decidable).toBe(false);
    expect(result.needsReview).toBe(true);
    expect(result.passed).toBe(false);
    expect(result.graded[1].status).toBe("needs_review");
    // The auto question still scores so staff can see partial results.
    expect(result.score).toBe(10);
  });
});

describe("pass boundary", () => {
  it("passes exactly at the pass mark", () => {
    const result = gradeExam({
      questions: [question({ questionId: "q1" })],
      answers: [{ questionId: "q1", chosenIndex: 1 }],
      marksByQuestion: marks,
      passMark: 10,
    });
    expect(result.passed).toBe(true);
  });

  it("fails one mark below", () => {
    const result = gradeExam({
      questions: [question({ questionId: "q1" })],
      answers: [{ questionId: "q1", chosenIndex: 1 }],
      marksByQuestion: { q1: 9 },
      passMark: 10,
    });
    expect(result.passed).toBe(false);
  });
});

describe("serialization", () => {
  it("round-trips graded answers", () => {
    const graded = gradeExam({
      questions: [question({ questionId: "q1" })],
      answers: [{ questionId: "q1", chosenIndex: 1 } as SubmittedAnswer],
      marksByQuestion: marks,
      passMark: 5,
    }).graded;
    const parsed = parseGradedAnswers(serializeGradedAnswers(graded));
    expect(parsed).toEqual(graded);
  });

  it("returns [] for malformed content", () => {
    expect(parseGradedAnswers("not json")).toEqual([]);
    expect(parseGradedAnswers("{}")).toEqual([]);
    expect(parseGradedAnswers(null)).toEqual([]);
  });
});

describe("normalizeAnswerText", () => {
  it("collapses whitespace, trims, and lowercases", () => {
    expect(normalizeAnswerText("  Hello   World \n")).toBe("hello world");
    expect(normalizeAnswerText(undefined)).toBe("");
  });
});
