"use server";

import { revalidatePath } from "next/cache";
import { logActivity } from "@/lib/activityLogStore";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import {
  archiveQuizDefinition,
  archiveQuizQuestion,
  archiveQuizVariant,
  getQuizDefinition,
  getQuizQuestions,
  invalidateQuizBankCache,
  replaceQuizSections,
  upsertQuizDefinition,
  upsertQuizQuestion,
  upsertQuizVariant,
} from "@/lib/quizBankStore";
import { invalidateCourseQuizCache, upsertCourseQuiz } from "@/lib/courseQuizStore";
import { planQuizImport } from "@/lib/quizImportValidation";
import { rowsFromUpload } from "@/lib/importFile";
import type {
  QuestionType,
  QuizCategory,
  QuizStatus,
  SectionType,
} from "@/lib/quizBank";

/** Question-bank writes are admin/system_admin only, re-checked server-side. */
async function requireQuizAdmin(): Promise<
  | { ok: true; email: string }
  | { ok: false; error: string }
> {
  const session = await getServerSession(authOptions);
  if (!session?.user) return { ok: false, error: "Unauthorized" };
  if (!["admin", "system_admin"].includes(session.user.role)) {
    return { ok: false, error: "Only admins can manage the question bank." };
  }
  return { ok: true, email: session.user.email || "" };
}

function refreshQuizPaths(quizId?: string): void {
  revalidatePath("/quizzes");
  if (quizId) revalidatePath(`/quizzes/${quizId}`);
}

export type QuizDefinitionInput = {
  quizId?: string;
  title: string;
  description: string;
  durationMinutes: number;
  totalMarks: number;
  passMark: number;
  randomize: boolean;
  categories: QuizCategory[];
  status: string;
};

export async function saveQuizDefinitionAction(
  input: QuizDefinitionInput,
): Promise<{ success: true; quizId: string } | { success: false; error: string }> {
  const gate = await requireQuizAdmin();
  if (!gate.ok) return { success: false, error: gate.error };

  const status = (["draft", "active", "archived"].includes(input.status)
    ? input.status
    : "draft") as QuizStatus;

  try {
    const result = await upsertQuizDefinition({
      quizId: input.quizId,
      title: String(input.title || ""),
      description: String(input.description || ""),
      durationMinutes: Number(input.durationMinutes),
      totalMarks: Number(input.totalMarks),
      passMark: Number(input.passMark),
      randomize: Boolean(input.randomize),
      categories: Array.isArray(input.categories) ? input.categories : [],
      status,
      createdBy: gate.email,
    });
    if (!result.ok) return { success: false, error: result.error };
    refreshQuizPaths(result.quiz.quizId);
    try { await logActivity({ actor: gate.email, action: "system-change", round: "", detail: `Saved quiz definition: ${result.quiz.title} (${result.quiz.quizId})` }); } catch {}
    return { success: true, quizId: result.quiz.quizId };
  } catch (error) {
    console.error("Failed to save quiz definition:", error);
    return { success: false, error: "Failed to save quiz." };
  }
}

export async function archiveQuizAction(
  quizId: string,
): Promise<{ success: true } | { success: false; error: string }> {
  const gate = await requireQuizAdmin();
  if (!gate.ok) return { success: false, error: gate.error };
  try {
    const archived = await archiveQuizDefinition(String(quizId || "").trim());
    if (!archived) return { success: false, error: "Quiz not found." };
    refreshQuizPaths(quizId);
    try { await logActivity({ actor: gate.email, action: "system-change", round: "", detail: `Archived quiz: ${quizId}` }); } catch {}
    return { success: true };
  } catch (error) {
    console.error("Failed to archive quiz:", error);
    return { success: false, error: "Failed to archive quiz." };
  }
}

export type QuizQuestionInput = {
  questionId?: string;
  courseId: string;
  sectionId: string;
  type: string;
  category: string;
  text: string;
  options: string[];
  blanks: { blankIndex: number; expectedAnswer: string }[];
  correctOptionIndex: number;
  expectedAnswer: string;
  points: number;
  active: boolean;
};

export async function saveQuizQuestionAction(
  input: QuizQuestionInput,
): Promise<{ success: true; questionId: string } | { success: false; error: string }> {
  const gate = await requireQuizAdmin();
  if (!gate.ok) return { success: false, error: gate.error };

  const type = String(input.type || "mcq_single");
  if (!["mcq_single", "code_completion", "output_trace", "essay", "practical"].includes(type)) {
    return { success: false, error: "Unknown question type." };
  }

  try {
    const result = await upsertQuizQuestion({
      questionId: input.questionId,
      courseId: String(input.courseId || ""),
      sectionId: String(input.sectionId || ""),
      type: type as QuestionType,
      category: String(input.category || ""),
      text: String(input.text || ""),
      options: Array.isArray(input.options) ? input.options : [],
      blanks: Array.isArray(input.blanks) ? input.blanks : [],
      correctOptionIndex: Number(input.correctOptionIndex),
      expectedAnswer: String(input.expectedAnswer || ""),
      points: Number(input.points),
      active: input.active !== false,
    });
    if (!result.ok) return { success: false, error: result.error };
    refreshQuizPaths();
    try { await logActivity({ actor: gate.email, action: "system-change", round: "", detail: `Saved quiz question: ${result.question.questionId} (${type})` }); } catch {}
    return { success: true, questionId: result.question.questionId };
  } catch (error) {
    console.error("Failed to save quiz question:", error);
    return { success: false, error: "Failed to save question." };
  }
}

export async function archiveQuestionAction(
  questionId: string,
): Promise<{ success: true } | { success: false; error: string }> {
  const gate = await requireQuizAdmin();
  if (!gate.ok) return { success: false, error: gate.error };
  try {
    const archived = await archiveQuizQuestion(String(questionId || "").trim());
    if (!archived) return { success: false, error: "Question not found." };
    refreshQuizPaths();
    try { await logActivity({ actor: gate.email, action: "system-change", round: "", detail: `Archived quiz question: ${String(questionId || "").trim()}` }); } catch {}
    return { success: true };
  } catch (error) {
    console.error("Failed to archive question:", error);
    return { success: false, error: "Failed to archive question." };
  }
}

export type SectionInput = {
  sectionId?: string;
  sectionLabel: string;
  type: string;
  weight: number;
  questionCount: number;
  order: number;
};

export async function saveQuizSectionsAction(
  quizId: string,
  sections: SectionInput[],
): Promise<{ success: true } | { success: false; error: string }> {
  const gate = await requireQuizAdmin();
  if (!gate.ok) return { success: false, error: gate.error };

  const cleanQuizId = String(quizId || "").trim();
  if (!cleanQuizId) return { success: false, error: "A quiz is required." };

  const validTypes: SectionType[] = [
    "mcq",
    "code_completion",
    "output_trace",
    "essay",
    "practical",
  ];
  const normalized = (Array.isArray(sections) ? sections : [])
    .map((section, index) => {
      const type = validTypes.includes(section.type as SectionType)
        ? (section.type as SectionType)
        : "mcq";
      return {
        sectionId: String(section.sectionId || "").trim(),
        quizId: cleanQuizId,
        sectionLabel: String(section.sectionLabel || "").trim(),
        type,
        weight: Number(section.weight) || 0,
        questionCount: Math.max(0, Math.trunc(Number(section.questionCount) || 0)),
        order: Number.isFinite(section.order) ? section.order : index + 1,
      };
    })
    .filter((section) => section.sectionLabel.length > 0);

  if (normalized.some((section) => section.weight < 0)) {
    return { success: false, error: "Section weights cannot be negative." };
  }

  try {
    await replaceQuizSections(cleanQuizId, normalized);
    refreshQuizPaths(cleanQuizId);
    try { await logActivity({ actor: gate.email, action: "system-change", round: "", detail: `Saved quiz sections: ${cleanQuizId} (${normalized.length})` }); } catch {}
    return { success: true };
  } catch (error) {
    console.error("Failed to save quiz sections:", error);
    return { success: false, error: "Failed to save sections." };
  }
}

export type QuizVariantInput = {
  variantId?: string;
  quizId: string;
  variantLabel: string;
  questionIds: string[];
  isActive: boolean;
};

export async function saveQuizVariantAction(
  input: QuizVariantInput,
): Promise<{ success: true; variantId: string } | { success: false; error: string }> {
  const gate = await requireQuizAdmin();
  if (!gate.ok) return { success: false, error: gate.error };
  try {
    const result = await upsertQuizVariant({
      variantId: input.variantId,
      quizId: String(input.quizId || ""),
      variantLabel: String(input.variantLabel || ""),
      questionIds: Array.isArray(input.questionIds) ? input.questionIds : [],
      isActive: input.isActive !== false,
    });
    if (!result.ok) return { success: false, error: result.error };
    refreshQuizPaths(input.quizId);
    try { await logActivity({ actor: gate.email, action: "system-change", round: "", detail: `Saved quiz variant: ${result.variant.variantId} (${input.quizId || ""})` }); } catch {}
    return { success: true, variantId: result.variant.variantId };
  } catch (error) {
    console.error("Failed to save quiz variant:", error);
    return { success: false, error: "Failed to save variant." };
  }
}

export async function archiveVariantAction(
  variantId: string,
): Promise<{ success: true } | { success: false; error: string }> {
  const gate = await requireQuizAdmin();
  if (!gate.ok) return { success: false, error: gate.error };
  try {
    const archived = await archiveQuizVariant(String(variantId || "").trim());
    if (!archived) return { success: false, error: "Variant not found." };
    refreshQuizPaths();
    try { await logActivity({ actor: gate.email, action: "system-change", round: "", detail: `Archived quiz variant: ${String(variantId || "").trim()}` }); } catch {}
    return { success: true };
  } catch (error) {
    console.error("Failed to archive variant:", error);
    return { success: false, error: "Failed to archive variant." };
  }
}

export type CourseBindingInput = {
  course: string;
  quizId: string;
  questionIds: string[];
  categoryWeights: QuizCategory[] | null;
  passMarkOverride: number | null;
  durationOverride: number | null;
  active: boolean;
};

export async function saveCourseBindingAction(
  input: CourseBindingInput,
): Promise<{ success: true } | { success: false; error: string }> {
  const gate = await requireQuizAdmin();
  if (!gate.ok) return { success: false, error: gate.error };
  try {
    const result = await upsertCourseQuiz({
      course: String(input.course || ""),
      quizId: String(input.quizId || ""),
      questionIds: Array.isArray(input.questionIds) ? input.questionIds : [],
      categoryWeights: Array.isArray(input.categoryWeights)
        ? input.categoryWeights
        : null,
      passMarkOverride:
        input.passMarkOverride === null ||
        input.passMarkOverride === undefined ||
        String(input.passMarkOverride).trim() === ""
          ? null
          : Number(input.passMarkOverride),
      durationOverride:
        input.durationOverride === null ||
        input.durationOverride === undefined ||
        String(input.durationOverride).trim() === ""
          ? null
          : Number(input.durationOverride),
      active: input.active !== false,
    });
    if (!result.ok) return { success: false, error: result.error };
    invalidateCourseQuizCache();
    refreshQuizPaths(input.quizId);
    try { await logActivity({ actor: gate.email, action: "system-change", round: "", detail: `Saved course quiz binding: ${String(input.course || "")} -> ${String(input.quizId || "")}` }); } catch {}
    return { success: true };
  } catch (error) {
    console.error("Failed to save course binding:", error);
    return { success: false, error: "Failed to save course binding." };
  }
}

export type QuizImportActionResult =
  | {
      success: true;
      imported: number;
      skipped: number;
      rowIssues: { rowNumber: number; messages: string[] }[];
      shortages: { category: string; requested: number; available: number }[];
      shortageSummary: string;
    }
  | {
      success: false;
      error: string;
      rowIssues?: { rowNumber: number; messages: string[] }[];
    };

const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
const MAX_IMPORT_ROWS = 2000;

/**
 * Bulk-imports questions from an uploaded .xlsx / .csv / .tsv file.
 * Parses the file server-side, validates every row (shared
 * lib/quizBankImport parser + missing category + duplicate text + invalid
 * correct index), reports category shortages, and writes only valid rows as
 * MCQ questions into the given course/section. Admin/system_admin only.
 */
export async function importQuizQuestionsAction(input: {
  quizId: string;
  courseId: string;
  sectionId?: string;
  fileName: string;
  fileBase64: string;
}): Promise<QuizImportActionResult> {
  const gate = await requireQuizAdmin();
  if (!gate.ok) return { success: false, error: gate.error };

  try {
    const quizId = String(input?.quizId || "").trim();
    const courseId = String(input?.courseId || "").trim();
    if (!quizId || !courseId) return { success: false, error: "Quiz and course are required." };

    const bytes = Buffer.from(String(input?.fileBase64 || ""), "base64");
    if (bytes.length === 0) return { success: false, error: "The uploaded file is empty." };
    if (bytes.length > MAX_IMPORT_BYTES) return { success: false, error: "File too large (max 5 MB)." };

    const quiz = await getQuizDefinition(quizId);
    if (!quiz) return { success: false, error: "Quiz not found." };

    let rawRows: string[][];
    try {
      rawRows = rowsFromUpload({ fileName: String(input?.fileName || ""), bytes });
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : "Could not read the file." };
    }
    if (rawRows.length === 0) return { success: false, error: "The file has no rows." };
    if (rawRows.length > MAX_IMPORT_ROWS) return { success: false, error: `Too many rows (max ${MAX_IMPORT_ROWS}).` };

    const bank = await getQuizQuestions(courseId);
    const plan = planQuizImport({
      rawRows,
      existing: bank.map((q) => ({ text: q.text, category: q.category, active: q.active })),
      categories: quiz.categories,
    });

    if (plan.rows.length === 0) {
      return {
        success: false,
        error: "No valid rows to import.",
        rowIssues: plan.rowIssues,
      };
    }

    const rowIssues = [...plan.rowIssues];
    let imported = 0;
    for (const row of plan.rows) {
      const q = row.question;
      const result = await upsertQuizQuestion({
        courseId,
        sectionId: String(input?.sectionId || ""),
        type: "mcq_single",
        category: q.category,
        text: q.prompt,
        options: q.options.map((o) => o.text),
        blanks: [],
        correctOptionIndex: q.correctOptionIndex,
        expectedAnswer: "",
        points: q.points,
        active: q.isActive,
      });
      if (result.ok) imported++;
      else rowIssues.push({ rowNumber: row.rowNumber, messages: [result.error] });
    }

    refreshQuizPaths(quizId);
    try { await logActivity({ actor: gate.email, action: "system-change", round: "", detail: `Imported quiz questions: ${courseId}/${quizId} (+${imported}, issues ${rowIssues.length})` }); } catch {}
    return {
      success: true,
      imported,
      skipped: rowIssues.length,
      rowIssues,
      shortages: plan.shortages,
      shortageSummary: plan.shortageSummary,
    };
  } catch (error) {
    console.error("Failed to import quiz questions:", error);
    return { success: false, error: "Failed to import questions." };
  }
}

/** Forces a fresh read after external sheet edits (manual refresh). */
export async function refreshQuizBankAction(): Promise<
  { success: true } | { success: false; error: string }
> {
  const gate = await requireQuizAdmin();
  if (!gate.ok) return { success: false, error: gate.error };
  invalidateQuizBankCache();
  refreshQuizPaths();
  return { success: true };
}
