/**
 * Server-only quiz bank IO for the `QuizDefinitions`, `QuizSections`,
 * `QuizQuestions`, and `QuizVariants` settings tabs.
 *
 * Client components must import from lib/quizBank.ts (pure) instead. Correct
 * answers live only in these sheet rows and are only ever read here, on the
 * server, after an exam submit.
 */

import { randomUUID } from "node:crypto";
import { addSheetRow, getAuthClient, getSettingsSpreadsheetId, getSettingsTabsWithIds, deleteSheetRow, invalidateTabsCache } from "@/lib/googleSheets";
import { getCollection, saveDb } from "@/lib/db";
import { deleteDocument, listDocuments, pgDocumentsEnabled, upsertDocument } from "@/lib/server/db/documentStore";
import { asSheetText } from "@/lib/validators";
import { cache } from "react";
import {
  QUIZ_DEFINITIONS_TAB,
  QUIZ_QUESTIONS_TAB,
  QUIZ_SECTIONS_TAB,
  QUIZ_VARIANTS_TAB,
  QUIZ_DEFINITION_HEADERS,
  QUIZ_QUESTION_HEADERS,
  QUIZ_SECTION_HEADERS,
  QUIZ_VARIANT_HEADERS,
  parseQuizDefinitionRow,
  parseQuizQuestionRow,
  parseQuizSectionRow,
  parseQuizVariantRow,
  validateQuizDefinition,
  validateQuizQuestion,
  type QuizDefinition,
  type QuizQuestion,
  type QuizSection,
  type QuizStatus,
  type QuizVariant,
} from "@/lib/quizBank";

const cacheTtlMs = 5 * 60_000;

type QuizBankData = {
  definitions: QuizDefinition[];
  sections: QuizSection[];
  questions: QuizQuestion[];
  variants: QuizVariant[];
  /** `title` -> sheetId, for row deletes. */
  tabSheetIds: Record<string, number>;
};

let cacheBox: { data: QuizBankData; ts: number } | null = null;
/** Set by every mutation (via invalidateQuizBankCache): DB copy is stale until next Sheets load repopulates it. */
let quizBankDirty = false;

export function invalidateQuizBankCache(): void {
  cacheBox = null;
  quizBankDirty = true;
}

const TAB_HEADERS: Record<string, string[]> = {
  [QUIZ_DEFINITIONS_TAB]: QUIZ_DEFINITION_HEADERS,
  [QUIZ_SECTIONS_TAB]: QUIZ_SECTION_HEADERS,
  [QUIZ_QUESTIONS_TAB]: QUIZ_QUESTION_HEADERS,
  [QUIZ_VARIANTS_TAB]: QUIZ_VARIANT_HEADERS,
};

function isParseRangeError(error: unknown): boolean {
  const err = error as { code?: number; message?: string };
  return err.code === 400 || Boolean(err.message?.includes("Unable to parse range"));
}

async function ensureTab(spreadsheetId: string, title: string): Promise<void> {
  const sheets = await getAuthClient();
  const headers = TAB_HEADERS[title] ?? [];
  try {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId,
      requestBody: {
        requests: [
          {
            addSheet: {
              properties: { title, gridProperties: { frozenRowCount: 1 } },
            },
          },
        ],
      },
    });
  } catch (error) {
    // Already-exists is expected on repeated ensures; only real failures throw.
    const err = error as { message?: string };
    if (!err.message?.toLowerCase().includes("already exists")) throw error;
  }
  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: `'${title}'!A1`,
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [headers] },
  });
  invalidateTabsCache();
}

async function fetchRows(title: string, columns: string): Promise<string[][]> {
  const spreadsheetId = getSettingsSpreadsheetId();
  const sheets = await getAuthClient();
  try {
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: `'${title}'!${columns}`,
    });
    return response.data.values || [];
  } catch (error) {
    if (isParseRangeError(error)) {
      await ensureTab(spreadsheetId, title);
      return [];
    }
    throw error;
  }
}

async function loadQuizBank(): Promise<QuizBankData> {
  const empty: QuizBankData = {
    definitions: [],
    sections: [],
    questions: [],
    variants: [],
    tabSheetIds: {},
  };
  try {
    getSettingsSpreadsheetId();
  } catch {
    console.error("SETTINGS_SPREADSHEET_ID missing");
    return empty;
  }
  try {
    const [definitionRows, sectionRows, questionRows, variantRows, tabs] = await Promise.all([
      fetchRows(QUIZ_DEFINITIONS_TAB, "A:M"),
      fetchRows(QUIZ_SECTIONS_TAB, "A:G"),
      fetchRows(QUIZ_QUESTIONS_TAB, "A:N"),
      fetchRows(QUIZ_VARIANTS_TAB, "A:G"),
      getSettingsTabsWithIds(),
    ]);
    const tabSheetIds: Record<string, number> = {};
    for (const tab of tabs) tabSheetIds[tab.title] = tab.sheetId;

    return {
      definitions: definitionRows.slice(1).map(parseQuizDefinitionRow).filter((q): q is QuizDefinition => Boolean(q)),
      sections: sectionRows.slice(1).map(parseQuizSectionRow).filter((s): s is QuizSection => Boolean(s)),
      questions: questionRows.slice(1).map(parseQuizQuestionRow).filter((q): q is QuizQuestion => Boolean(q)),
      variants: variantRows.slice(1).map(parseQuizVariantRow).filter((v): v is QuizVariant => Boolean(v)),
      tabSheetIds,
    };
  } catch (error) {
    console.error("Error loading quiz bank:", error);
    throw error;
  }
}

async function loadQuizBankFromDb(): Promise<QuizBankData | null> {
  try {
    let definitions: QuizDefinition[];
    let sections: QuizSection[];
    let questions: QuizQuestion[];
    let variants: QuizVariant[];

    if (pgDocumentsEnabled()) {
      const [defs, secs, qs, vars] = await Promise.all([
        listDocuments("quiz_definitions"),
        listDocuments("quiz_sections"),
        listDocuments("quiz_questions"),
        listDocuments("quiz_variants"),
      ]);
      definitions = defs as unknown as QuizDefinition[];
      sections = secs as unknown as QuizSection[];
      questions = qs as unknown as QuizQuestion[];
      variants = vars as unknown as QuizVariant[];
    } else {
      const [defs, secs, qs, vars] = await Promise.all([
        getCollection("quiz_definitions"),
        getCollection("quiz_sections"),
        getCollection("quiz_questions"),
        getCollection("quiz_variants"),
      ]);
      definitions = defs.find() as unknown as QuizDefinition[];
      sections = secs.find() as unknown as QuizSection[];
      questions = qs.find() as unknown as QuizQuestion[];
      variants = vars.find() as unknown as QuizVariant[];
    }

    if (definitions.length === 0 && questions.length === 0) return null;
    const tabSheetIds: Record<string, number> = {};
    try {
      const tabs = await getSettingsTabsWithIds();
      for (const tab of tabs) tabSheetIds[tab.title] = tab.sheetId;
    } catch {
      /* sheet targeting unavailable; DB reads still work */
    }
    return {
      definitions,
      sections,
      questions,
      variants,
      tabSheetIds,
    };
  } catch (error) {
    console.error("Error loading quiz bank from DB:", error);
    return null;
  }
}

async function populateQuizBankDb(data: QuizBankData): Promise<void> {
  const putAll = async (
    collection: string,
    keyField: string,
    docs: Record<string, unknown>[],
  ) => {
    if (pgDocumentsEnabled()) {
      const existing = await listDocuments(collection);
      const nextKeys = new Set(docs.map((doc) => String(doc[keyField] || "")));
      for (const doc of docs) {
        const key = String(doc[keyField] || "");
        if (key) await upsertDocument(collection, key, doc);
      }
      for (const doc of existing) {
        const key = String(doc[keyField] || "");
        if (key && !nextKeys.has(key)) await deleteDocument(collection, key);
      }
      return;
    }
    const col = await getCollection(collection);
    for (const d of col.find() as Record<string, unknown>[]) {
      col.findAndRemove({ [keyField]: d[keyField] } as never);
    }
    for (const doc of docs) col.insert(doc as never);
  };
  await putAll("quiz_definitions", "quizId", data.definitions as unknown as Record<string, unknown>[]);
  await putAll("quiz_sections", "sectionId", data.sections as unknown as Record<string, unknown>[]);
  await putAll("quiz_questions", "questionId", data.questions as unknown as Record<string, unknown>[]);
  await putAll("quiz_variants", "variantId", data.variants as unknown as Record<string, unknown>[]);
  if (!pgDocumentsEnabled()) await saveDb();
}

async function getQuizBankCached(): Promise<QuizBankData> {
  if (!pgDocumentsEnabled() && cacheBox && Date.now() - cacheBox.ts < cacheTtlMs) return cacheBox.data;
  // DB-primary when populated and not dirtied by a mutation since last load.
  if (!quizBankDirty) {
    const fromDb = await loadQuizBankFromDb();
    if (fromDb) {
      cacheBox = { data: fromDb, ts: Date.now() };
      return fromDb;
    }
  }
  try {
    const data = await loadQuizBank();
    cacheBox = { data, ts: Date.now() };
    quizBankDirty = false;
    void populateQuizBankDb(data).catch((e) =>
      console.error("Failed to populate quiz bank DB from Sheets:", e),
    );
    return data;
  } catch {
    // Sheets unavailable: fall back to the DB copy (DB-primary design).
    const fromDb = await loadQuizBankFromDb();
    if (fromDb) {
      cacheBox = { data: fromDb, ts: Date.now() };
      quizBankDirty = false;
      return fromDb;
    }
    return { definitions: [], sections: [], questions: [], variants: [], tabSheetIds: {} };
  }
}

export const getQuizDefinitions = cache(async (): Promise<QuizDefinition[]> => {
  return (await getQuizBankCached()).definitions;
});

export const getQuizQuestions = cache(async (courseId?: string): Promise<QuizQuestion[]> => {
  const questions = (await getQuizBankCached()).questions;
  if (!courseId) return questions;
  return questions.filter((q) => q.courseId === courseId);
});

export const getQuizSections = cache(async (quizId?: string): Promise<QuizSection[]> => {
  const sections = (await getQuizBankCached()).sections;
  const filtered = quizId ? sections.filter((s) => s.quizId === quizId) : sections;
  return [...filtered].sort((a, b) => a.order - b.order);
});

export const getQuizVariants = cache(async (quizId?: string): Promise<QuizVariant[]> => {
  const variants = (await getQuizBankCached()).variants;
  return quizId ? variants.filter((v) => v.quizId === quizId) : variants;
});

export const getQuizDefinition = cache(async (quizId: string): Promise<QuizDefinition | null> => {
  return (await getQuizBankCached()).definitions.find((q) => q.quizId === quizId) ?? null;
});

function columnLetter(index: number): string {
  let label = "";
  let value = index;
  while (value > 0) {
    const remainder = (value - 1) % 26;
    label = String.fromCharCode(65 + remainder) + label;
    value = Math.floor((value - 1) / 26);
  }
  return label || "A";
}

function rowEnd(columns: number): string {
  return columnLetter(columns);
}

async function writeRowById(
  title: string,
  idColumnRows: string[][],
  id: string,
  row: (string | number | boolean)[],
): Promise<void> {
  const spreadsheetId = getSettingsSpreadsheetId();
  const sheets = await getAuthClient();
  const rowIndex = idColumnRows.findIndex(
    (candidate) => String(candidate[0] || "").trim() === id,
  );
  if (rowIndex !== -1) {
    const sheetRow = rowIndex + 1;
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range: `'${title}'!A${sheetRow}:${rowEnd(row.length)}${sheetRow}`,
      valueInputOption: "USER_ENTERED",
      requestBody: {
        values: [row.map((v) => asSheetText(String(v ?? "")))],
      },
    });
  } else {
    await addSheetRow(title, row, spreadsheetId);
  }
}

export type UpsertQuizResult =
  | { ok: true; quiz: QuizDefinition }
  | { ok: false; error: string };

/** Creates or updates a quiz definition. Editing an active quiz bumps version. */
export async function upsertQuizDefinition(input: {
  quizId?: string;
  title: string;
  description: string;
  durationMinutes: number;
  totalMarks: number;
  passMark: number;
  randomize: boolean;
  categories: QuizDefinition["categories"];
  status: QuizStatus;
  createdBy: string;
}): Promise<UpsertQuizResult> {
  const existingRows = await fetchRows(QUIZ_DEFINITIONS_TAB, "A:A");
  const existing = input.quizId
    ? (await getQuizBankCached()).definitions.find((q) => q.quizId === input.quizId) ?? null
    : null;
  const now = new Date().toISOString();
  const quizId = input.quizId?.trim() || `quiz-${randomUUID()}`;

  const validation = validateQuizDefinition({
    quizId,
    title: input.title,
    description: input.description,
    durationMinutes: input.durationMinutes,
    totalMarks: input.totalMarks,
    passMark: input.passMark,
    randomize: input.randomize,
    categories: input.categories,
    version: existing?.version ?? 1,
    status: input.status,
    createdBy: existing?.createdBy ?? input.createdBy,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  });
  if (!validation.valid) return { ok: false, error: validation.error };

  const changed =
    !existing ||
    existing.title !== validation.quiz.title ||
    existing.description !== validation.quiz.description ||
    existing.durationMinutes !== validation.quiz.durationMinutes ||
    existing.totalMarks !== validation.quiz.totalMarks ||
    existing.passMark !== validation.quiz.passMark ||
    existing.randomize !== validation.quiz.randomize ||
    JSON.stringify(existing.categories) !== JSON.stringify(validation.quiz.categories);
  const version = existing && existing.status === "active" && changed
    ? existing.version + 1
    : existing?.version ?? 1;

  const finalQuiz: QuizDefinition = {
    ...validation.quiz,
    version,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };
  await writeRowById(QUIZ_DEFINITIONS_TAB, existingRows, quizId, [
    finalQuiz.quizId,
    finalQuiz.title,
    finalQuiz.description,
    finalQuiz.durationMinutes,
    finalQuiz.totalMarks,
    finalQuiz.passMark,
    String(finalQuiz.randomize),
    JSON.stringify(finalQuiz.categories),
    finalQuiz.version,
    finalQuiz.status,
    finalQuiz.createdBy,
    finalQuiz.createdAt,
    finalQuiz.updatedAt,
  ]);
  if (pgDocumentsEnabled()) {
    await upsertDocument("quiz_definitions", finalQuiz.quizId, finalQuiz as unknown as Record<string, unknown>);
  } else {
    const col = await getCollection("quiz_definitions");
    const doc = col.findOne({ quizId: finalQuiz.quizId } as never);
    if (doc) col.update({ ...doc, ...finalQuiz } as never);
    else col.insert(finalQuiz as unknown as Record<string, unknown>);
    await saveDb();
  }
  invalidateQuizBankCache();
  return { ok: true, quiz: finalQuiz };
}

/** Archives a quiz so it can no longer be launched. */
export async function archiveQuizDefinition(quizId: string): Promise<boolean> {
  const existing = (await getQuizBankCached()).definitions.find((q) => q.quizId === quizId);
  if (!existing) return false;
  const rows = await fetchRows(QUIZ_DEFINITIONS_TAB, "A:A");
  const updatedAt = new Date().toISOString();
  await writeRowById(QUIZ_DEFINITIONS_TAB, rows, quizId, [
    existing.quizId,
    existing.title,
    existing.description,
    existing.durationMinutes,
    existing.totalMarks,
    existing.passMark,
    String(existing.randomize),
    JSON.stringify(existing.categories),
    existing.version,
    "archived",
    existing.createdBy,
    existing.createdAt,
    updatedAt,
  ]);
  if (pgDocumentsEnabled()) {
    await upsertDocument("quiz_definitions", quizId, {
      ...(existing as unknown as Record<string, unknown>),
      status: "archived",
      updatedAt,
    });
  } else {
    const col = await getCollection("quiz_definitions");
    const doc = col.findOne({ quizId } as never);
    if (doc) col.update({ ...doc, status: "archived", updatedAt } as never);
    await saveDb();
  }
  invalidateQuizBankCache();
  return true;
}

export type UpsertQuestionResult =
  | { ok: true; question: QuizQuestion }
  | { ok: false; error: string };

/** Creates or updates a course-owned question. */
export async function upsertQuizQuestion(input: {
  questionId?: string;
  courseId: string;
  sectionId: string;
  type: QuizQuestion["type"];
  category: string;
  text: string;
  options: string[];
  blanks: QuizQuestion["blanks"];
  correctOptionIndex: number;
  expectedAnswer: string;
  points: number;
  active: boolean;
}): Promise<UpsertQuestionResult> {
  const now = new Date().toISOString();
  const questionId = input.questionId?.trim() || `q-${randomUUID()}`;
  const rows = await fetchRows(QUIZ_QUESTIONS_TAB, "A:A");
  const existing = input.questionId
    ? (await getQuizBankCached()).questions.find((q) => q.questionId === input.questionId) ?? null
    : null;

  const validation = validateQuizQuestion({
    ...input,
    questionId,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  });
  if (!validation.valid) return { ok: false, error: validation.error };

  const question: QuizQuestion = {
    ...validation.question,
    questionId,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };
  await writeRowById(QUIZ_QUESTIONS_TAB, rows, questionId, [
    question.questionId,
    question.courseId,
    question.sectionId,
    question.type,
    question.category,
    question.text,
    JSON.stringify(question.options),
    JSON.stringify(question.blanks),
    question.correctOptionIndex >= 0 ? question.correctOptionIndex : "",
    question.expectedAnswer,
    question.points,
    String(question.active),
    question.createdAt,
    question.updatedAt,
  ]);
  if (pgDocumentsEnabled()) {
    await upsertDocument("quiz_questions", question.questionId, question as unknown as Record<string, unknown>);
  } else {
    const col = await getCollection("quiz_questions");
    const doc = col.findOne({ questionId: question.questionId } as never);
    if (doc) col.update({ ...doc, ...question } as never);
    else col.insert(question as unknown as Record<string, unknown>);
    await saveDb();
  }
  invalidateQuizBankCache();
  return { ok: true, question };
}

/** Soft-deletes a question by flipping `Active` to false. */
export async function archiveQuizQuestion(questionId: string): Promise<boolean> {
  const existing = (await getQuizBankCached()).questions.find((q) => q.questionId === questionId);
  if (!existing) return false;
  const rows = await fetchRows(QUIZ_QUESTIONS_TAB, "A:A");
  const updatedAt = new Date().toISOString();
  await writeRowById(QUIZ_QUESTIONS_TAB, rows, questionId, [
    existing.questionId,
    existing.courseId,
    existing.sectionId,
    existing.type,
    existing.category,
    existing.text,
    JSON.stringify(existing.options),
    JSON.stringify(existing.blanks),
    existing.correctOptionIndex >= 0 ? existing.correctOptionIndex : "",
    existing.expectedAnswer,
    existing.points,
    "FALSE",
    existing.createdAt,
    updatedAt,
  ]);
  if (pgDocumentsEnabled()) {
    await upsertDocument("quiz_questions", questionId, {
      ...(existing as unknown as Record<string, unknown>),
      active: false,
      updatedAt,
    });
  } else {
    const col = await getCollection("quiz_questions");
    const doc = col.findOne({ questionId } as never);
    if (doc) col.update({ ...doc, active: false, updatedAt } as never);
    await saveDb();
  }
  invalidateQuizBankCache();
  return true;
}

export type UpsertVariantResult =
  | { ok: true; variant: QuizVariant }
  | { ok: false; error: string };

/** Creates or updates a quiz variant (Model A/B/C/D). */
export async function upsertQuizVariant(input: {
  variantId?: string;
  quizId: string;
  variantLabel: string;
  questionIds: string[];
  isActive: boolean;
}): Promise<UpsertVariantResult> {
  const quizId = input.quizId.trim();
  const variantLabel = input.variantLabel.trim();
  if (!quizId) return { ok: false, error: "A quiz is required." };
  if (!variantLabel) return { ok: false, error: "A variant label is required." };
  const questionIds = input.questionIds.map((id) => id.trim()).filter((id) => id.length > 0);
  if (questionIds.length === 0) {
    return { ok: false, error: "A variant needs at least one question." };
  }

  const now = new Date().toISOString();
  const variantId = input.variantId?.trim() || `variant-${randomUUID()}`;
  const rows = await fetchRows(QUIZ_VARIANTS_TAB, "A:A");
  const existing = input.variantId
    ? (await getQuizBankCached()).variants.find((v) => v.variantId === input.variantId) ?? null
    : null;
  const variant: QuizVariant = {
    variantId,
    quizId,
    variantLabel,
    questionIds,
    pointsOverrides: existing?.pointsOverrides ?? {},
    isActive: input.isActive,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };
  await writeRowById(QUIZ_VARIANTS_TAB, rows, variantId, [
    variant.variantId,
    variant.quizId,
    variant.variantLabel,
    JSON.stringify(
      variant.questionIds.map((id) =>
        variant.pointsOverrides[id] !== undefined
          ? { questionId: id, pointsOverride: variant.pointsOverrides[id] }
          : { questionId: id },
      ),
    ),
    String(variant.isActive),
    variant.createdAt,
    variant.updatedAt,
  ]);
  if (pgDocumentsEnabled()) {
    await upsertDocument("quiz_variants", variant.variantId, variant as unknown as Record<string, unknown>);
  } else {
    const col = await getCollection("quiz_variants");
    const doc = col.findOne({ variantId: variant.variantId } as never);
    if (doc) col.update({ ...doc, ...variant } as never);
    else col.insert(variant as unknown as Record<string, unknown>);
    await saveDb();
  }
  invalidateQuizBankCache();
  return { ok: true, variant };
}

export async function archiveQuizVariant(variantId: string): Promise<boolean> {
  const existing = (await getQuizBankCached()).variants.find((v) => v.variantId === variantId);
  if (!existing) return false;
  const rows = await fetchRows(QUIZ_VARIANTS_TAB, "A:A");
  const updatedAt = new Date().toISOString();
  await writeRowById(QUIZ_VARIANTS_TAB, rows, variantId, [
    existing.variantId,
    existing.quizId,
    existing.variantLabel,
    JSON.stringify(
      existing.questionIds.map((id) =>
        existing.pointsOverrides[id] !== undefined
          ? { questionId: id, pointsOverride: existing.pointsOverrides[id] }
          : { questionId: id },
      ),
    ),
    "FALSE",
    existing.createdAt,
    updatedAt,
  ]);
  if (pgDocumentsEnabled()) {
    await upsertDocument("quiz_variants", variantId, {
      ...(existing as unknown as Record<string, unknown>),
      isActive: false,
      updatedAt,
    });
  } else {
    const col = await getCollection("quiz_variants");
    const doc = col.findOne({ variantId } as never);
    if (doc) col.update({ ...doc, isActive: false, updatedAt } as never);
    await saveDb();
  }
  invalidateQuizBankCache();
  return true;
}

/**
 * Replaces every section row for a quiz. Existing rows are rewritten first,
 * extras are appended, and leftover rows are deleted bottom-up.
 */
export async function replaceQuizSections(
  quizId: string,
  sections: QuizSection[],
): Promise<void> {
  const spreadsheetId = getSettingsSpreadsheetId();
  const rows = await fetchRows(QUIZ_SECTIONS_TAB, "A:G");
  const normalized = sections.map((section, index) => ({
    ...section,
    quizId,
    sectionId: section.sectionId?.trim() || `section-${randomUUID()}`,
    order: Number.isFinite(section.order) ? section.order : index + 1,
  }));

  // Sorted ascending: the lowest rows are reused, the highest are leftovers.
  const existingByQuiz = rows
    .map((row, index) => ({ sectionId: String(row[0] || "").trim(), rowIndex: index + 1, row }))
    .filter((entry) => String(entry.row[1] || "").trim() === quizId)
    .sort((a, b) => a.rowIndex - b.rowIndex);

  const toPayload = (section: (typeof normalized)[number]) => [
    section.sectionId,
    quizId,
    section.sectionLabel,
    section.type,
    section.weight,
    section.questionCount,
    section.order,
  ];

  const reusedCount = Math.min(existingByQuiz.length, normalized.length);
  for (let index = 0; index < reusedCount; index++) {
    const sheetRow = existingByQuiz[index].rowIndex;
    const sheets = await getAuthClient();
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range: `'${QUIZ_SECTIONS_TAB}'!A${sheetRow}:G${sheetRow}`,
      valueInputOption: "USER_ENTERED",
      requestBody: {
        values: [toPayload(normalized[index]).map((v) => asSheetText(String(v ?? "")))],
      },
    });
  }
  for (let index = reusedCount; index < normalized.length; index++) {
    await addSheetRow(QUIZ_SECTIONS_TAB, toPayload(normalized[index]), spreadsheetId);
  }

  // Only rows past the reused count are surplus. Delete bottom-up so the
  // earlier row indexes stay valid.
  const leftovers = existingByQuiz.slice(normalized.length).sort((a, b) => b.rowIndex - a.rowIndex);
  if (leftovers.length > 0) {
    const tabs = await getSettingsTabsWithIds();
    const tab = tabs.find((entry) => entry.title === QUIZ_SECTIONS_TAB);
    if (tab) {
      for (const leftover of leftovers) {
        await deleteSheetRow(tab.sheetId, leftover.rowIndex - 1, spreadsheetId);
      }
    }
  }
  if (pgDocumentsEnabled()) {
    const nextIds = new Set(normalized.map((s) => s.sectionId));
    for (const section of normalized) {
      await upsertDocument("quiz_sections", section.sectionId, section as unknown as Record<string, unknown>);
    }
    const existingPg = await listDocuments("quiz_sections");
    for (const doc of existingPg) {
      const sid = String(doc.sectionId || "").trim();
      if (String(doc.quizId || "").trim() === quizId && sid && !nextIds.has(sid)) {
        await deleteDocument("quiz_sections", sid);
      }
    }
    for (const leftover of leftovers) {
      if (leftover.sectionId && !nextIds.has(leftover.sectionId)) {
        await deleteDocument("quiz_sections", leftover.sectionId);
      }
    }
  } else {
    const col = await getCollection("quiz_sections");
    const nextIds = new Set(normalized.map((s) => s.sectionId));
    for (const doc of col.find() as Record<string, unknown>[]) {
      const sid = String(doc.sectionId || "").trim();
      if (String(doc.quizId || "").trim() === quizId && sid && !nextIds.has(sid)) {
        col.findAndRemove({ sectionId: sid } as never);
      }
    }
    for (const section of normalized) {
      const doc = col.findOne({ sectionId: section.sectionId } as never);
      if (doc) col.update({ ...doc, ...section } as never);
      else col.insert(section as unknown as Record<string, unknown>);
    }
    await saveDb();
  }
  invalidateQuizBankCache();
}
