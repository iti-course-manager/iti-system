import { describe, expect, it } from "vitest";
import {
  computeCategoryMarks,
  computeQuestionMarks,
  createSeededRng,
  parseQuizDefinitionRow,
  parseQuizQuestionRow,
  resolveDuration,
  resolvePassMark,
  selectQuestions,
  selectVariantQuestions,
  toClientQuestion,
  validateQuizDefinition,
  validateQuizQuestion,
  type QuizCategory,
  type QuizDefinition,
  type QuizQuestion,
  type QuizVariant,
} from "@/lib/quizBank";

const categories: QuizCategory[] = [
  { name: "Basics", questionCount: 2, weight: 60 },
  { name: "Code", questionCount: 1, weight: 40 },
];

function question(overrides: Partial<QuizQuestion>): QuizQuestion {
  return {
    questionId: "q1",
    courseId: "Python",
    sectionId: "s1",
    type: "mcq_single",
    category: "Basics",
    text: "Question?",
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

describe("parseQuizQuestionRow", () => {
  it("parses JSON options, blanks, and correct index", () => {
    const row = [
      "q9",
      "Python",
      "s1",
      "mcq_single",
      "Basics",
      "Pick one",
      '["x","y","z"]',
      "",
      "2",
      "",
      "3",
      "TRUE",
      "t0",
      "t1",
    ];
    const parsed = parseQuizQuestionRow(row);
    expect(parsed?.options).toEqual(["x", "y", "z"]);
    expect(parsed?.correctOptionIndex).toBe(2);
    expect(parsed?.points).toBe(3);
    expect(parsed?.active).toBe(true);
  });

  it("treats a blank correct index as -1", () => {
    const parsed = parseQuizQuestionRow([
      "q1",
      "Python",
      "s1",
      "essay",
      "Essay",
      "Explain",
      "[]",
      "[]",
      "",
      '"answer"',
      "5",
      "TRUE",
      "",
      "",
    ]);
    expect(parsed?.correctOptionIndex).toBe(-1);
    expect(parsed?.expectedAnswer).toBe('"answer"');
  });

  it("returns null without an id", () => {
    expect(parseQuizQuestionRow(["", "Python"])).toBeNull();
  });
});

describe("validateQuizDefinition", () => {
  const base: QuizDefinition = {
    quizId: "quiz-1",
    title: "Python L2",
    description: "",
    durationMinutes: 60,
    totalMarks: 25,
    passMark: 15,
    randomize: true,
    categories,
    version: 1,
    status: "draft",
    createdBy: "admin@iti.local",
    createdAt: "",
    updatedAt: "",
  };

  it("accepts a coherent quiz", () => {
    const result = validateQuizDefinition(base);
    expect(result.valid).toBe(true);
  });

  it("rejects total marks <= 0", () => {
    const result = validateQuizDefinition({ ...base, totalMarks: 0 });
    expect(result).toEqual({
      valid: false,
      error: "Total marks must be greater than 0.",
    });
  });

  it("rejects a pass mark above total", () => {
    const result = validateQuizDefinition({ ...base, passMark: 30 });
    expect(result.valid).toBe(false);
  });

  it("rejects weights that do not sum to 100", () => {
    const result = validateQuizDefinition({
      ...base,
      categories: [{ name: "Only", questionCount: 1, weight: 90 }],
    });
    expect(result).toEqual({
      valid: false,
      error: "Category weights must sum to 100.",
    });
  });

  it("rejects duplicate categories", () => {
    const result = validateQuizDefinition({
      ...base,
      categories: [
        { name: "Basics", questionCount: 1, weight: 50 },
        { name: "basics", questionCount: 1, weight: 50 },
      ],
    });
    expect(result).toEqual({
      valid: false,
      error: "Duplicate category: basics.",
    });
  });

  it("rejects durations outside 1..240", () => {
    expect(validateQuizDefinition({ ...base, durationMinutes: 0 }).valid).toBe(false);
    expect(validateQuizDefinition({ ...base, durationMinutes: 241 }).valid).toBe(false);
  });
});

describe("validateQuizQuestion", () => {
  it("requires a valid MCQ correct option", () => {
    const result = validateQuizQuestion({
      courseId: "Python",
      text: "Pick",
      type: "mcq_single",
      options: ["a", "b"],
      correctOptionIndex: 5,
      points: 1,
    });
    expect(result).toEqual({
      valid: false,
      error: "Choose a valid correct option.",
    });
  });

  it("requires expected answers for code completion blanks", () => {
    const result = validateQuizQuestion({
      courseId: "Python",
      text: "for x in ___",
      type: "code_completion",
      blanks: [{ blankIndex: 0, expectedAnswer: "" }],
      points: 1,
    });
    expect(result).toEqual({
      valid: false,
      error: "Every blank needs an expected answer.",
    });
  });

  it("clears answer fields that do not apply to the type", () => {
    const result = validateQuizQuestion({
      courseId: "Python",
      text: "Explain loops",
      type: "essay",
      options: ["a", "b"],
      correctOptionIndex: 1,
      expectedAnswer: "Loops repeat",
      points: 2,
    });
    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.question.options).toEqual([]);
      expect(result.question.correctOptionIndex).toBe(-1);
    }
  });
});

describe("toClientQuestion", () => {
  it("strips correct answers and blank expected answers", () => {
    const client = toClientQuestion(
      question({
        options: ["int", "str"],
        correctOptionIndex: 1,
        blanks: [{ blankIndex: 0, expectedAnswer: "in" }],
        expectedAnswer: "secret",
      }),
    );
    expect(client).not.toHaveProperty("correctOptionIndex");
    expect(client).not.toHaveProperty("expectedAnswer");
    expect(client).not.toHaveProperty("blanks");
    expect(JSON.stringify(client)).not.toContain("secret");
    expect(JSON.stringify(client)).not.toContain('"in"');
  });

  it("exposes blank indexes for code-completion UIs", () => {
    const client = toClientQuestion(
      question({
        type: "code_completion",
        blanks: [
          { blankIndex: 0, expectedAnswer: "in" },
          { blankIndex: 2, expectedAnswer: "range" },
        ],
      }),
    );
    expect(client.blankIndexes).toEqual([0, 2]);
  });
});

describe("marks math", () => {
  it("scales category weights against total marks", () => {
    expect(computeCategoryMarks(categories, 25)).toEqual({
      Basics: 15,
      Code: 10,
    });
  });

  it("splits category marks across questions by relative points", () => {
    const questions = [
      question({ questionId: "a", category: "Basics", points: 1 }),
      question({ questionId: "b", category: "Basics", points: 3 }),
      question({ questionId: "c", category: "Code", points: 2 }),
    ];
    const result = computeQuestionMarks(questions, categories, 20);
    // Basics = 12 marks, split 1:3; Code = 8 marks.
    expect(result.marksByQuestion).toEqual({ a: 3, b: 9, c: 8 });
    expect(result.total).toBe(20);
  });
});

describe("seeded selection", () => {
  const pool: QuizQuestion[] = [
    question({ questionId: "b1", category: "Basics" }),
    question({ questionId: "b2", category: "Basics" }),
    question({ questionId: "b3", category: "Basics" }),
    question({ questionId: "c1", category: "Code" }),
    question({ questionId: "c2", category: "Code" }),
  ];

  it("is deterministic for the same seed", () => {
    const first = selectQuestions(pool, categories, "seed-42");
    const second = selectQuestions(pool, categories, "seed-42");
    expect(first.selected.map((q) => q.questionId)).toEqual(
      second.selected.map((q) => q.questionId),
    );
  });

  it("draws the configured count per category", () => {
    const { selected, shortages } = selectQuestions(pool, categories, "seed-42");
    expect(selected.filter((q) => q.category === "Basics")).toHaveLength(2);
    expect(selected.filter((q) => q.category === "Code")).toHaveLength(1);
    expect(shortages).toEqual([]);
  });

  it("reports shortages instead of silently under-filling", () => {
    const { shortages } = selectQuestions(
      [question({ questionId: "only", category: "Basics" })],
      categories,
      "seed",
    );
    expect(shortages).toEqual([
      { category: "Basics", requested: 2, available: 1 },
      { category: "Code", requested: 1, available: 0 },
    ]);
  });

  it("never selects inactive questions", () => {
    const { selected } = selectQuestions(
      [question({ questionId: "off", active: false })],
      [{ name: "Basics", questionCount: 1, weight: 100 }],
      "seed",
    );
    expect(selected).toEqual([]);
  });

  it("produces a varied but reproducible stream", () => {
    const a = createSeededRng("same")();
    const b = createSeededRng("same")();
    const c = createSeededRng("other")();
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });
});

describe("variants and overrides", () => {
  const pool: QuizQuestion[] = [
    question({ questionId: "q1" }),
    question({ questionId: "q2" }),
    question({ questionId: "q3" }),
  ];

  it("resolves pinned variant questions in variant order", () => {
    const variant: QuizVariant = {
      variantId: "v1",
      quizId: "quiz-1",
      variantLabel: "Model A",
      questionIds: ["q3", "q1"],
      pointsOverrides: {},
      isActive: true,
      createdAt: "",
      updatedAt: "",
    };
    expect(selectVariantQuestions(pool, variant).map((q) => q.questionId)).toEqual([
      "q3",
      "q1",
    ]);
  });

  it("prefers a valid pass/duration override and ignores an invalid one", () => {
    const quiz: QuizDefinition = {
      quizId: "quiz-1",
      title: "T",
      description: "",
      durationMinutes: 60,
      totalMarks: 20,
      passMark: 10,
      randomize: false,
      categories,
      version: 1,
      status: "active",
      createdBy: "",
      createdAt: "",
      updatedAt: "",
    };
    expect(resolvePassMark(quiz, 12)).toBe(12);
    expect(resolvePassMark(quiz, 99)).toBe(10);
    expect(resolveDuration(quiz, 30)).toBe(30);
    expect(resolveDuration(quiz, 0)).toBe(60);
  });
});

describe("parseQuizDefinitionRow", () => {
  it("defaults a missing version to 1 and unknown status to draft", () => {
    const row = [
      "quiz-1",
      "Title",
      "",
      "45",
      "25",
      "15",
      "TRUE",
      '[{"name":"Basics","questionCount":2,"weight":100}]',
      "",
      "weird",
      "author",
      "",
      "",
    ];
    const parsed = parseQuizDefinitionRow(row);
    expect(parsed?.version).toBe(1);
    expect(parsed?.status).toBe("draft");
    expect(parsed?.categories).toEqual([
      { name: "Basics", questionCount: 2, weight: 100 },
    ]);
  });
});
