/**
 * Server-only announcement store (DB-first, Sheets backup).
 */
import { randomUUID } from "node:crypto";
import { cache } from "react";
import { getCollection, saveDb } from "@/lib/db";
import { listDocuments, pgDocumentsEnabled, upsertDocument } from "@/lib/server/db/documentStore";
import { addSheetRow, getAuthClient, getSettingsSpreadsheetId, getSettingsTabsWithIds, invalidateTabsCache, updateSheetRow } from "@/lib/googleSheets";
import { emitter } from "@/lib/emitter";
import type { UserRole } from "@/lib/types";
import {
  ANNOUNCEMENT_HEADERS,
  ANNOUNCEMENT_READ_HEADERS,
  ANNOUNCEMENT_READS_TAB,
  ANNOUNCEMENTS_TAB,
  canSeeAnnouncement,
  normalizeEmail,
  normalizeEmails,
  normalizeRoles,
  parseAnnouncementReadRow,
  parseAnnouncementRow,
  serializeAnnouncement,
  type Announcement,
  type AnnouncementRead,
} from "@/lib/announcements";

const cacheTtlMs = 30_000;
let annCache: { data: Announcement[]; ts: number } | null = null;
let readCache: { data: AnnouncementRead[]; ts: number } | null = null;
function invalidate() { annCache = null; readCache = null; }

async function ensureTab(spreadsheetId: string, title: string, headers: readonly string[]) {
  const sheets = await getAuthClient();
  await sheets.spreadsheets.batchUpdate({ spreadsheetId, requestBody: { requests: [{ addSheet: { properties: { title, gridProperties: { frozenRowCount: 1 } } } }] } });
  await sheets.spreadsheets.values.update({ spreadsheetId, range: `'${title}'!A1`, valueInputOption: "USER_ENTERED", requestBody: { values: [headers as unknown as string[]] } });
  invalidateTabsCache();
}

function docToAnnouncement(d: Record<string, unknown>): Announcement | null {
  const id = String(d.id || "").trim();
  const title = String(d.title || "").trim();
  if (!id || !title) return null;
  return {
    id,
    title,
    body: String(d.body || ""),
    createdByEmail: normalizeEmail(d.createdByEmail),
    createdByName: String(d.createdByName || ""),
    createdAt: String(d.createdAt || ""),
    updatedAt: String(d.updatedAt || ""),
    pinned: d.pinned === true || String(d.pinned).toLowerCase() === "true",
    expiresAt: String(d.expiresAt || ""),
    archivedAt: String(d.archivedAt || ""),
    audience: {
      audienceAll: d.audienceAll === true || String(d.audienceAll).toLowerCase() === "true",
      roles: normalizeRoles(d.audienceRoles ?? d.roles),
      emails: normalizeEmails(d.audienceEmails ?? d.emails),
    },
  };
}

async function getAllFromDb(): Promise<Announcement[]> {
  try {
    if (pgDocumentsEnabled()) {
      return (await listDocuments("announcements")).map(docToAnnouncement).filter((a): a is Announcement => Boolean(a));
    }
    const col = await getCollection("announcements");
    return (col.find() as Record<string, unknown>[]).map(docToAnnouncement).filter((a): a is Announcement => Boolean(a));
  } catch { return []; }
}

async function fetchFromSheets(): Promise<Announcement[]> {
  let spreadsheetId = "";
  try { spreadsheetId = getSettingsSpreadsheetId(); } catch { return []; }
  const sheets = await getAuthClient();
  let response;
  try {
    response = await sheets.spreadsheets.values.get({ spreadsheetId, range: `'${ANNOUNCEMENTS_TAB}'!A:M` });
  } catch (error: unknown) {
    const err = error as { code?: number; message?: string };
    if (err.code === 400 || (err.message && err.message.includes("Unable to parse range"))) {
      await ensureTab(spreadsheetId, ANNOUNCEMENTS_TAB, ANNOUNCEMENT_HEADERS);
      return [];
    }
    throw error;
  }
  const rows = response.data.values || [];
  return rows.slice(1).map((r) => parseAnnouncementRow(r as string[])).filter((a): a is Announcement => Boolean(a));
}

export const getAllAnnouncements = cache(async (): Promise<Announcement[]> => {
  if (!pgDocumentsEnabled() && annCache && Date.now() - annCache.ts < cacheTtlMs) return annCache.data;
  const db = await getAllFromDb();
  if (db.length > 0) { annCache = { data: db, ts: Date.now() }; return db; }
  try {
    const sheet = await fetchFromSheets();
    annCache = { data: sheet, ts: Date.now() };
    if (sheet.length > 0) {
      void (async () => {
        try {
          if (pgDocumentsEnabled()) {
            for (const a of sheet) {
              const doc = { ...a, audienceRoles: a.audience.roles, audienceEmails: a.audience.emails, audienceAll: a.audience.audienceAll } as unknown as Record<string, unknown>;
              await upsertDocument("announcements", a.id, doc);
            }
          } else {
            const col = await getCollection("announcements");
            for (const a of sheet) {
              const existing = col.findOne({ id: a.id } as object);
              const doc = { ...a, audienceRoles: a.audience.roles, audienceEmails: a.audience.emails, audienceAll: a.audience.audienceAll };
              if (existing) Object.assign(existing, doc); else col.insert(doc as unknown as Record<string, unknown>);
            }
            await saveDb();
          }
        } catch (e) { console.error("Failed to populate announcements DB:", e); }
      })();
    }
    return sheet;
  } catch { return []; }
});

export async function getVisibleAnnouncementsForUser(user: { email: string; role: UserRole }): Promise<Announcement[]> {
  const all = await getAllAnnouncements();
  return all
    .filter((a) => canSeeAnnouncement(a, user))
    .sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return String(b.createdAt).localeCompare(String(a.createdAt));
    });
}

async function upsertAnnouncementDb(a: Announcement) {
  const doc = { ...a, audienceRoles: a.audience.roles, audienceEmails: a.audience.emails, audienceAll: a.audience.audienceAll } as unknown as Record<string, unknown>;
  if (pgDocumentsEnabled()) {
    await upsertDocument("announcements", a.id, doc);
    return;
  }
  const col = await getCollection("announcements");
  const existing = col.findOne({ id: a.id } as object) as Record<string, unknown> | null;
  if (existing) Object.assign(existing, doc); else col.insert(doc);
  await saveDb();
}

async function backupAnnouncementToSheets(a: Announcement) {
  const spreadsheetId = getSettingsSpreadsheetId();
  const tabs = await getSettingsTabsWithIds();
  if (!tabs.some((t) => t.title === ANNOUNCEMENTS_TAB)) await ensureTab(spreadsheetId, ANNOUNCEMENTS_TAB, ANNOUNCEMENT_HEADERS);
  const sheets = await getAuthClient();
  let response;
  try { response = await sheets.spreadsheets.values.get({ spreadsheetId, range: `'${ANNOUNCEMENTS_TAB}'!A:A` }); }
  catch { await ensureTab(spreadsheetId, ANNOUNCEMENTS_TAB, ANNOUNCEMENT_HEADERS); response = await sheets.spreadsheets.values.get({ spreadsheetId, range: `'${ANNOUNCEMENTS_TAB}'!A:A` }); }
  const rows = response.data.values || [];
  const idx = rows.slice(1).findIndex((r) => String(r[0] || "") === a.id);
  if (idx !== -1) await updateSheetRow(ANNOUNCEMENTS_TAB, idx + 2, serializeAnnouncement(a), spreadsheetId);
  else await addSheetRow(ANNOUNCEMENTS_TAB, serializeAnnouncement(a), spreadsheetId);
}

export async function createAnnouncement(input: {
  title: string;
  body: string;
  createdByEmail: string;
  createdByName: string;
  audienceAll?: boolean;
  roles?: UserRole[];
  emails?: string[];
  pinned?: boolean;
  expiresAt?: string;
}): Promise<{ success: boolean; announcement?: Announcement; error?: string }> {
  try {
    const title = String(input.title || "").trim();
    const body = String(input.body || "").trim();
    if (!title) return { success: false, error: "Title is required." };
    if (!body) return { success: false, error: "Message is required." };
    const now = new Date().toISOString();
    const announcement: Announcement = {
      id: `ann-${Date.now().toString(36)}-${randomUUID().slice(0, 8)}`,
      title,
      body,
      createdByEmail: normalizeEmail(input.createdByEmail),
      createdByName: String(input.createdByName || "").trim(),
      createdAt: now,
      updatedAt: now,
      pinned: Boolean(input.pinned),
      expiresAt: String(input.expiresAt || "").trim(),
      archivedAt: "",
      audience: {
        audienceAll: Boolean(input.audienceAll),
        roles: normalizeRoles(input.roles),
        emails: normalizeEmails(input.emails),
      },
    };
    await upsertAnnouncementDb(announcement);
    invalidate();
    try { await backupAnnouncementToSheets(announcement); } catch (e) { console.error("Failed to back up announcement:", e); }
    emitter.emit("announcement:new", { id: announcement.id });
    return { success: true, announcement };
  } catch (error) {
    console.error("Failed to create announcement:", error);
    return { success: false, error: "Failed to create announcement." };
  }
}

export async function archiveAnnouncement(id: string): Promise<{ success: boolean; error?: string }> {
  try {
    const all = await getAllAnnouncements();
    const existing = all.find((a) => a.id === id);
    if (!existing) return { success: false, error: "Announcement not found." };
    const updated = { ...existing, archivedAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    await upsertAnnouncementDb(updated);
    invalidate();
    try { await backupAnnouncementToSheets(updated); } catch (e) { console.error("Failed to back up announcement archive:", e); }
    emitter.emit("announcement:update", { id });
    return { success: true };
  } catch (error) {
    console.error("Failed to archive announcement:", error);
    return { success: false, error: "Failed to archive announcement." };
  }
}

async function getReadsFromDb(): Promise<AnnouncementRead[]> {
  try {
    if (pgDocumentsEnabled()) {
      return (await listDocuments("announcement_reads")).map((d) => ({
        announcementId: String(d.announcementId || ""),
        email: normalizeEmail(d.email),
        readAt: String(d.readAt || ""),
      })).filter((r) => r.announcementId && r.email);
    }
    const col = await getCollection("announcement_reads");
    return (col.find() as Record<string, unknown>[]).map((d) => ({
      announcementId: String(d.announcementId || ""),
      email: normalizeEmail(d.email),
      readAt: String(d.readAt || ""),
    })).filter((r) => r.announcementId && r.email);
  } catch { return []; }
}

async function fetchReadsFromSheets(): Promise<AnnouncementRead[]> {
  let spreadsheetId = "";
  try { spreadsheetId = getSettingsSpreadsheetId(); } catch { return []; }
  const sheets = await getAuthClient();
  let response;
  try { response = await sheets.spreadsheets.values.get({ spreadsheetId, range: `'${ANNOUNCEMENT_READS_TAB}'!A:C` }); }
  catch (error: unknown) {
    const err = error as { code?: number; message?: string };
    if (err.code === 400 || (err.message && err.message.includes("Unable to parse range"))) { await ensureTab(spreadsheetId, ANNOUNCEMENT_READS_TAB, ANNOUNCEMENT_READ_HEADERS); return []; }
    throw error;
  }
  return (response.data.values || []).slice(1).map((r) => parseAnnouncementReadRow(r as string[])).filter((r): r is AnnouncementRead => Boolean(r));
}

export const getAnnouncementReads = cache(async (): Promise<AnnouncementRead[]> => {
  if (!pgDocumentsEnabled() && readCache && Date.now() - readCache.ts < cacheTtlMs) return readCache.data;
  const db = await getReadsFromDb();
  if (db.length > 0) { readCache = { data: db, ts: Date.now() }; return db; }
  try {
    const sheet = await fetchReadsFromSheets();
    readCache = { data: sheet, ts: Date.now() };
    if (sheet.length > 0) {
      void (async () => {
        try {
          if (pgDocumentsEnabled()) {
            for (const r of sheet) {
              await upsertDocument("announcement_reads", `${r.announcementId}:${r.email}`, r as unknown as Record<string, unknown>);
            }
          } else {
            const col = await getCollection("announcement_reads");
            for (const r of sheet) {
              const existing = (col.find() as Record<string, unknown>[]).find((d) => d.announcementId === r.announcementId && normalizeEmail(d.email) === r.email);
              if (existing) Object.assign(existing, r); else col.insert(r as unknown as Record<string, unknown>);
            }
            await saveDb();
          }
        } catch (e) { console.error("Failed to populate announcement reads DB:", e); }
      })();
    }
    return sheet;
  } catch { return []; }
});

export async function markAnnouncementRead(announcementId: string, email: string): Promise<void> {
  const e = normalizeEmail(email);
  if (!announcementId || !e) return;
  const doc = { announcementId, email: e, readAt: new Date().toISOString() };
  if (pgDocumentsEnabled()) {
    await upsertDocument("announcement_reads", `${announcementId}:${e}`, doc as unknown as Record<string, unknown>);
  } else {
    const col = await getCollection("announcement_reads");
    const existing = (col.find() as Record<string, unknown>[]).find((d) => d.announcementId === announcementId && normalizeEmail(d.email) === e);
    if (existing) Object.assign(existing, doc); else col.insert(doc as unknown as Record<string, unknown>);
    await saveDb();
  }
  invalidate();
  // best-effort sheet backup (append-only style not necessary; simple upsert)
  try {
    const spreadsheetId = getSettingsSpreadsheetId();
    const tabs = await getSettingsTabsWithIds();
    if (!tabs.some((t) => t.title === ANNOUNCEMENT_READS_TAB)) await ensureTab(spreadsheetId, ANNOUNCEMENT_READS_TAB, ANNOUNCEMENT_READ_HEADERS);
    const sheets = await getAuthClient();
    let response;
    try { response = await sheets.spreadsheets.values.get({ spreadsheetId, range: `'${ANNOUNCEMENT_READS_TAB}'!A:C` }); }
    catch { await ensureTab(spreadsheetId, ANNOUNCEMENT_READS_TAB, ANNOUNCEMENT_READ_HEADERS); response = await sheets.spreadsheets.values.get({ spreadsheetId, range: `'${ANNOUNCEMENT_READS_TAB}'!A:C` }); }
    const rows = response.data.values || [];
    const idx = rows.slice(1).findIndex((r) => String(r[0] || "") === announcementId && normalizeEmail(r[1]) === e);
    const payload = [announcementId, e, doc.readAt];
    if (idx !== -1) await updateSheetRow(ANNOUNCEMENT_READS_TAB, idx + 2, payload, spreadsheetId);
    else await addSheetRow(ANNOUNCEMENT_READS_TAB, payload, spreadsheetId);
  } catch (err) { console.error("Failed to back up announcement read:", err); }
}

export async function getUnreadAnnouncementCount(user: { email: string; role: UserRole }): Promise<number> {
  const [visible, reads] = await Promise.all([getVisibleAnnouncementsForUser(user), getAnnouncementReads()]);
  const email = normalizeEmail(user.email);
  const readSet = new Set(reads.filter((r) => r.email === email).map((r) => r.announcementId));
  return visible.filter((a) => !readSet.has(a.id)).length;
}

export async function getAllAnnouncementsFromDb(): Promise<Announcement[]> { return getAllFromDb(); }
export async function getAllAnnouncementReadsFromDb(): Promise<AnnouncementRead[]> { return getReadsFromDb(); }
