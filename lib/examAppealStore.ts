/**
 * Server-only IO for exam appeals (DB collection `exam_appeals`, Sheets
 * backup tab `ExamAppeals`). DB-first like exam attempts.
 */

import { randomUUID } from "node:crypto";
import { cache } from "react";
import { getCollection, saveDb } from "@/lib/db";
import { getDocument, listDocuments, pgDocumentsEnabled, upsertDocument } from "@/lib/server/db/documentStore";
import { getAuthClient, getSettingsSpreadsheetId, addSheetRow, invalidateTabsCache } from "@/lib/googleSheets";
import {
  EXAM_APPEAL_HEADERS,
  EXAM_APPEALS_TAB,
  parseExamAppealRow,
  serializeExamAppeal,
  type ExamAppeal,
} from "@/lib/appeal";

let cacheBox: { data: ExamAppeal[]; ts: number } | null = null;
const CACHE_TTL_MS = 60_000;

export function invalidateExamAppealCache(): void {
  cacheBox = null;
}

function docToAppeal(doc: Record<string, unknown>): ExamAppeal | null {
  const attemptId = String(doc.attemptId || "").trim();
  const id = String(doc.id || "").trim();
  if (!id || !attemptId) return null;
  return {
    id,
    attemptId,
    course: String(doc.course || ""),
    reason: String(doc.reason || ""),
    note: String(doc.note || "") || undefined,
    status: (["pending", "approved", "rejected"].includes(String(doc.status))
      ? String(doc.status)
      : "pending") as ExamAppeal["status"],
    outcome: (doc.outcome as ExamAppeal["outcome"]) || undefined,
    overrideScore: doc.overrideScore !== undefined && doc.overrideScore !== "" ? Number(doc.overrideScore) : undefined,
    filedBy: String(doc.filedBy || ""),
    filedAt: String(doc.filedAt || ""),
    decidedBy: String(doc.decidedBy || "") || undefined,
    decidedAt: String(doc.decidedAt || "") || undefined,
    decisionNote: String(doc.decisionNote || "") || undefined,
  };
}

export async function getAllExamAppealsFromDb(): Promise<ExamAppeal[]> {
  try {
    const docs = pgDocumentsEnabled()
      ? await listDocuments("exam_appeals")
      : ((await getCollection("exam_appeals")).find() as Record<string, unknown>[]);
    return docs
      .map(docToAppeal)
      .filter((a): a is ExamAppeal => Boolean(a))
      .sort((a, b) => (b.filedAt || "").localeCompare(a.filedAt || ""));
  } catch (error) {
    console.error("Error getting exam appeals from DB:", error);
    return [];
  }
}

async function ensureTab(spreadsheetId: string): Promise<void> {
  const sheets = await getAuthClient();
  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: { requests: [{ addSheet: { properties: { title: EXAM_APPEALS_TAB, gridProperties: { frozenRowCount: 1 } } } }] },
  });
  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: `'${EXAM_APPEALS_TAB}'!A1`,
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [[...EXAM_APPEAL_HEADERS]] },
  });
  invalidateTabsCache();
}

export async function fetchExamAppealsFromSheets(): Promise<ExamAppeal[]> {
  let spreadsheetId: string;
  try {
    spreadsheetId = getSettingsSpreadsheetId();
  } catch {
    return [];
  }
  try {
    const sheets = await getAuthClient();
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: `'${EXAM_APPEALS_TAB}'!A:M`,
    });
    const rows = response.data.values || [];
    return rows
      .slice(1)
      .map((r) => parseExamAppealRow(r as string[]))
      .filter((a): a is ExamAppeal => Boolean(a));
  } catch {
    return [];
  }
}

export const getExamAppeals = cache(async (): Promise<ExamAppeal[]> => {
  if (!pgDocumentsEnabled() && cacheBox && Date.now() - cacheBox.ts < CACHE_TTL_MS) return cacheBox.data;
  let data = await getAllExamAppealsFromDb();
  if (data.length === 0) {
    data = await fetchExamAppealsFromSheets();
    if (data.length > 0) {
      void (async () => {
        try {
          if (pgDocumentsEnabled()) {
            for (const a of data) {
              await upsertDocument("exam_appeals", a.id, a as unknown as Record<string, unknown>);
            }
          } else {
            const col = await getCollection("exam_appeals");
            for (const a of data) {
              const existing = col.findOne({ id: a.id } as object) as Record<string, unknown> | null;
              if (existing) Object.assign(existing, a);
              else col.insert(a as unknown as Record<string, unknown>);
            }
            await saveDb();
          }
        } catch (e) {
          console.error("Failed to populate exam appeals DB from Sheets:", e);
        }
      })();
    }
  }
  if (data.length > 0) cacheBox = { data, ts: Date.now() };
  return data;
});

export async function getExamAppeal(id: string): Promise<ExamAppeal | null> {
  const all = await getExamAppeals();
  return all.find((a) => a.id === id) ?? null;
}

export async function listAppealsForAttempt(attemptId: string): Promise<ExamAppeal[]> {
  const all = await getExamAppeals();
  return all.filter((a) => a.attemptId === attemptId);
}

/** Create a pending appeal. DB first, Sheets backup best-effort. */
export async function createExamAppeal(input: {
  attemptId: string;
  course: string;
  reason: string;
  note?: string;
  filedBy: string;
}): Promise<ExamAppeal> {
  const appeal: ExamAppeal = {
    id: `appeal-${randomUUID()}`,
    attemptId: input.attemptId,
    course: input.course,
    reason: input.reason,
    note: input.note?.trim().slice(0, 500) || undefined,
    status: "pending",
    filedBy: input.filedBy,
    filedAt: new Date().toISOString(),
  };
  if (pgDocumentsEnabled()) {
    await upsertDocument("exam_appeals", appeal.id, appeal as unknown as Record<string, unknown>);
  } else {
    const col = await getCollection("exam_appeals");
    col.insert(appeal as unknown as Record<string, unknown>);
    await saveDb();
  }
  invalidateExamAppealCache();
  try {
    const spreadsheetId = getSettingsSpreadsheetId();
    const sheets = await getAuthClient();
    try {
      await sheets.spreadsheets.values.get({ spreadsheetId, range: `'${EXAM_APPEALS_TAB}'!A1` });
    } catch {
      await ensureTab(spreadsheetId);
    }
    await addSheetRow(EXAM_APPEALS_TAB, serializeExamAppeal(appeal), spreadsheetId);
  } catch (e) {
    console.error("Exam appeal Sheets backup failed (saved in DB):", e);
  }
  return appeal;
}

/** Apply a decision. DB first, Sheets backup best-effort (row update by AppealId). */
export async function decideExamAppeal(
  appealId: string,
  patch: {
    status: "approved" | "rejected";
    outcome: ExamAppeal["outcome"];
    overrideScore?: number;
    decidedBy: string;
    decisionNote?: string;
  },
): Promise<ExamAppeal | null> {
  const now = new Date().toISOString();
  let updated: ExamAppeal | null = null;
  if (pgDocumentsEnabled()) {
    const doc = await getDocument("exam_appeals", appealId);
    if (!doc) return null;
    const next = { ...doc, status: patch.status, outcome: patch.outcome, overrideScore: patch.overrideScore, decidedBy: patch.decidedBy, decidedAt: now, decisionNote: patch.decisionNote?.trim().slice(0, 500) || undefined };
    await upsertDocument("exam_appeals", appealId, next);
    updated = docToAppeal(next);
  } else {
    const col = await getCollection("exam_appeals");
    const doc = col.findOne({ id: appealId } as object) as Record<string, unknown> | null;
    if (!doc) return null;
    Object.assign(doc, {
      status: patch.status,
      outcome: patch.outcome,
      overrideScore: patch.overrideScore,
      decidedBy: patch.decidedBy,
      decidedAt: now,
      decisionNote: patch.decisionNote?.trim().slice(0, 500) || undefined,
    });
    await saveDb();
    updated = docToAppeal(doc);
  }
  invalidateExamAppealCache();
  try {
    const spreadsheetId = getSettingsSpreadsheetId();
    const sheets = await getAuthClient();
    const response = await sheets.spreadsheets.values.get({ spreadsheetId, range: `'${EXAM_APPEALS_TAB}'!A:A` });
    const rows = response.data.values || [];
    const idx = rows.findIndex((r) => String(r[0] || "").trim() === appealId);
    if (idx !== -1 && updated) {
      await sheets.spreadsheets.values.update({
        spreadsheetId,
        range: `'${EXAM_APPEALS_TAB}'!A${idx + 1}:M${idx + 1}`,
        valueInputOption: "USER_ENTERED",
        requestBody: { values: [serializeExamAppeal(updated)] },
      });
    }
  } catch (e) {
    console.error("Exam appeal decision Sheets backup failed (saved in DB):", e);
  }
  return updated;
}
