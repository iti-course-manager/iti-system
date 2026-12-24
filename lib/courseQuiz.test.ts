import { describe, expect, it } from "vitest";
import {
  bindingQuestionPool,
  parseCourseQuizRow,
  resolveEffectiveQuiz,
  validateCourseQuiz,
  type CourseQuiz,
} from "@/lib/courseQuiz";
import type { QuizDefinition, QuizQuestion } from "@/lib/quizBank";

const quiz: QuizDefinition = {
  quizId: "quiz-1",
  title: "Python L2",
  description: "",
  durationMinutes: 60,
  totalMarks: 25,
  passMark: 15,
  randomize: true,
  categories: [{ name: "Basics", questionCount: 2, weight: 100 }],
  version: 3,
  status: "active",
  createdBy: "",
  createdAt: "",
  updatedAt: "",
};

const binding: CourseQuiz = {
  course: "Python",
  quizId: "quiz-1",
  questionIds: [],
  categoryWeights: null,
  passMarkOverride: null,
  durationOverride: null,
  active: true,
  createdAt: "",
  updatedAt: "",
};

function question(overrides: Partial<QuizQuestion>): QuizQuestion {
  return {
    questionId: "q1",
    courseId: "Python",
    sectionId: "s1",
    type: "mcq_single",
    category: "Basics",
    text: "Q",
    options: ["a", "b"],
    blanks: [],
    correctOptionIndex: 0,
    expectedAnswer: "",
    points: 1,
    active: true,
    createdAt: "",
    updatedAt: "",
    ...overrides,
  };
}

describe("parseCourseQuizRow", () => {
  it("parses overrides and pinned questions", () => {
    const parsed = parseCourseQuizRow([
      "Python",
      "quiz-1",
      '[{"questionId":"q1"},{"questionId":"q2"}]',
      '[{"name":"Basics","weight":100}]',
      "12",
      "30",
      "TRUE",
      "a",
      "b",
    ]);
    expect(parsed).toEqual({
      course: "Python",
      quizId: "quiz-1",
      questionIds: ["q1", "q2"],
      categoryWeights: [{ name: "Basics", weight: 100, questionCount: 0 }],
      passMarkOverride: 12,
      durationOverride: 30,
      active: true,
      createdAt: "a",
      updatedAt: "b",
    });
  });

  it("returns null when course or quiz is missing", () => {
    expect(parseCourseQuizRow(["Python", ""])).toBeNull();
    expect(parseCourseQuizRow(["", "quiz-1"])).toBeNull();
  });
});

describe("validateCourseQuiz", () => {
  it("accepts a blank override", () => {
    const result = validateCourseQuiz({
      course: "Python",
      quizId: "quiz-1",
    });
    expect(result.valid).toBe(true);
  });

  it("rejects non-positive/over-100 weights, negative counts, and duplicate categories", () => {
    expect(
      validateCourseQuiz({
        course: "Python",
        quizId: "quiz-1",
        categoryWeights: [{ name: "A", weight: 0, questionCount: 1 }, { name: "B", weight: 100, questionCount: 1 }],
      }).valid,
    ).toBe(false);
    expect(
      validateCourseQuiz({
        course: "Python",
        quizId: "quiz-1",
        categoryWeights: [{ name: "A", weight: 100, questionCount: -1 }],
      }).valid,
    ).toBe(false);
    expect(
      validateCourseQuiz({
        course: "Python",
        quizId: "quiz-1",
        categoryWeights: [{ name: "A", weight: 50, questionCount: 0 }, { name: "a", weight: 50, questionCount: 0 }],
      }).valid,
    ).toBe(false);
    expect(
      validateCourseQuiz({
        course: "Python",
        quizId: "quiz-1",
        categoryWeights: [{ name: "A", weight: 100, questionCount: 0 }],
      }).valid,
    ).toBe(true);
  });

  it("rejects override weights that do not sum to 100", () => {
    const result = validateCourseQuiz({
      course: "Python",
      quizId: "quiz-1",
      categoryWeights: [{ name: "Basics", weight: 90 }],
    });
    expect(result).toEqual({
      valid: false,
      error: "Override category weights must sum to 100.",
    });
  });

  it("rejects an out-of-range duration override", () => {
    const result = validateCourseQuiz({
      course: "Python",
      quizId: "quiz-1",
      durationOverride: 0,
    });
    expect(result.valid).toBe(false);
  });
});

describe("resolveEffectiveQuiz", () => {
  it("uses definition values when the binding has no overrides", () => {
    expect(resolveEffectiveQuiz(quiz, binding)).toEqual({
      quizId: "quiz-1",
      version: 3,
      course: "Python",
      categories: quiz.categories,
      totalMarks: 25,
      passMark: 15,
      durationMinutes: 60,
      questionIds: [],
      randomize: true,
    });
  });

  it("applies valid overrides", () => {
    const effective = resolveEffectiveQuiz(quiz, {
      ...binding,
      categoryWeights: [{ name: "Code", questionCount: 1, weight: 100 }],
      passMarkOverride: 10,
      durationOverride: 45,
    });
    expect(effective.categories).toEqual([
      { name: "Code", questionCount: 1, weight: 100 },
    ]);
    expect(effective.passMark).toBe(10);
    expect(effective.durationMinutes).toBe(45);
  });

  it("falls back on an invalid pass override", () => {
    const effective = resolveEffectiveQuiz(quiz, { ...binding, passMarkOverride: 99 });
    expect(effective.passMark).toBe(15);
  });
});

describe("bindingQuestionPool", () => {
  const pool = [
    question({ questionId: "q1" }),
    question({ questionId: "q2" }),
    question({ questionId: "q3", courseId: "SQL" }),
    question({ questionId: "q4", active: false }),
  ];

  it("returns every active course question when no ids are pinned", () => {
    expect(bindingQuestionPool(binding, pool).map((q) => q.questionId)).toEqual([
      "q1",
      "q2",
    ]);
  });

  it("pins ids in binding order and drops inactive/missing ones", () => {
    expect(
      bindingQuestionPool({ ...binding, questionIds: ["q4", "q2", "missing", "q1"] }, pool).map(
        (q) => q.questionId,
      ),
    ).toEqual(["q2", "q1"]);
  });
});
