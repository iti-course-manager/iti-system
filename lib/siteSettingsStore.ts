/**
 * Server-only site/business settings IO (DB `site_settings` singleton,
 * Sheets tab `SiteSettings` backup). Business config only — never secrets.
 */

import { cache } from "react";
import { getCollection, saveDb } from "@/lib/db";
import { getAuthClient, getSettingsSpreadsheetId, getSettingsTabsWithIds, addSheetRow, invalidateTabsCache } from "@/lib/googleSheets";
import { getDocument, pgDocumentsEnabled, upsertDocument } from "@/lib/server/db/documentStore";
import {
  SITE_SETTINGS_HEADERS,
  SITE_SETTINGS_TAB,
  normalizeSiteSettings,
  parseSiteSettingsRow,
  serializeSiteSettingsRow,
  type SiteSettings,
} from "@/lib/siteSettings";

let cacheBox: { data: SiteSettings; ts: number } | null = null;
const CACHE_TTL_MS = 60_000;

export function invalidateSiteSettingsCache(): void {
  cacheBox = null;
}

async function getFromDb(): Promise<SiteSettings | null> {
  try {
    if (pgDocumentsEnabled()) {
      const doc = await getDocument("site_settings", "singleton");
      return doc ? normalizeSiteSettings(doc) : null;
    }
    const col = await getCollection("site_settings");
    const doc = col.findOne({ id: "singleton" } as object) as Record<string, unknown> | null;
    return doc ? normalizeSiteSettings(doc) : null;
  } catch {
    return null;
  }
}

export async function fetchSiteSettingsFromSheets(): Promise<SiteSettings | null> {
  return fetchFromSheets();
}

async function fetchFromSheets(): Promise<SiteSettings | null> {
  try {
    const spreadsheetId = getSettingsSpreadsheetId();
    const sheets = await getAuthClient();
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: `'${SITE_SETTINGS_TAB}'!A:K`,
    });
    const rows = response.data.values || [];
    for (const row of rows.slice(1)) {
      const parsed = parseSiteSettingsRow(row as string[]);
      if (parsed) return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

async function persistToDb(settings: SiteSettings): Promise<void> {
  const doc = { id: "singleton", ...settings } as unknown as Record<string, unknown>;
  if (pgDocumentsEnabled()) {
    await upsertDocument("site_settings", "singleton", doc);
    return;
  }
  const col = await getCollection("site_settings");
  const existing = col.findOne({ id: "singleton" } as object) as Record<string, unknown> | null;
  if (existing) Object.assign(existing, doc);
  else col.insert(doc);
  await saveDb();
}

export const getSiteSettings = cache(async (): Promise<SiteSettings> => {
  if (!pgDocumentsEnabled() && cacheBox && Date.now() - cacheBox.ts < CACHE_TTL_MS) return cacheBox.data;
  let data = await getFromDb();
  if (!data) {
    data = await fetchFromSheets();
    if (data) void persistToDb(data).catch(() => undefined);
  }
  const resolved = data ?? normalizeSiteSettings(null);
  cacheBox = { data: resolved, ts: Date.now() };
  return resolved;
});

async function ensureTab(spreadsheetId: string): Promise<void> {
  const sheets = await getAuthClient();
  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: { requests: [{ addSheet: { properties: { title: SITE_SETTINGS_TAB, gridProperties: { frozenRowCount: 1 } } } }] },
  });
  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: `'${SITE_SETTINGS_TAB}'!A1`,
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [[...SITE_SETTINGS_HEADERS]] },
  });
  invalidateTabsCache();
}

/** Save site settings (DB first, Sheets one-row backup best-effort). */
export async function upsertSiteSettings(
  input: Partial<SiteSettings>,
  updatedBy: string,
): Promise<SiteSettings> {
  const current = await getSiteSettings();
  const next = normalizeSiteSettings({
    ...current,
    ...input,
    updatedAt: new Date().toISOString(),
    updatedBy,
  });
  await persistToDb(next);
  invalidateSiteSettingsCache();
  try {
    const spreadsheetId = getSettingsSpreadsheetId();
    const tabs = await getSettingsTabsWithIds();
    if (!tabs.some((t) => t.title === SITE_SETTINGS_TAB)) await ensureTab(spreadsheetId);
    const sheets = await getAuthClient();
    const response = await sheets.spreadsheets.values.get({ spreadsheetId, range: `'${SITE_SETTINGS_TAB}'!A:A` });
    const rows = response.data.values || [];
    const idx = rows.findIndex((r) => String(r[0] || "").trim() === "singleton");
    if (idx !== -1) {
      await sheets.spreadsheets.values.update({
        spreadsheetId,
        range: `'${SITE_SETTINGS_TAB}'!A${idx + 1}:K${idx + 1}`,
        valueInputOption: "RAW",
        requestBody: { values: [serializeSiteSettingsRow(next)] },
      });
    } else {
      await addSheetRow(SITE_SETTINGS_TAB, serializeSiteSettingsRow(next), spreadsheetId);
    }
  } catch (e) {
    console.error("Site settings Sheets backup failed (saved in DB):", e);
  }
  return next;
}

/** All rows for DB→Sheets push (0 or 1 singleton rows). */
export async function getAllSiteSettingsFromDb(): Promise<SiteSettings[]> {
  const data = await getFromDb();
  return data ? [data] : [];
}
