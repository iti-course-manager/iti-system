import { google, sheets_v4, Auth } from "googleapis";
import { cache } from "react";
import { asSheetText } from "@/lib/validators";
import {
  getDbRegistration,
  getDbRound,
  listDbRounds,
  saveDbRegistration,
  saveDbRegistrationHeaders,
  saveDbRound,
} from "@/lib/db";

let cachedSheetsClient: sheets_v4.Sheets | null = null;
let cachedAuth: Auth.GoogleAuth | null = null;

/**
 * Authenticates and returns the Google Sheets API client.
 */
export async function getAuthClient() {
  if (cachedSheetsClient) return cachedSheetsClient;

  const clientEmail = process.env.GOOGLE_CLIENT_EMAIL;
  // Handle newline characters in the private key from env variables
  const privateKey = process.env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, "\n");

  if (!clientEmail || !privateKey) {
    throw new Error("Missing Google credentials (GOOGLE_CLIENT_EMAIL or GOOGLE_PRIVATE_KEY) in environment variables.");
  }

  cachedAuth = new google.auth.GoogleAuth({
    credentials: {
      client_email: clientEmail,
      private_key: privateKey,
    },
    // We request Drive scope as well to allow sharing the newly created spreadsheet
    scopes: [
      "https://www.googleapis.com/auth/spreadsheets",
      "https://www.googleapis.com/auth/drive",
    ],
  });

cachedSheetsClient = google.sheets({
    version: "v4",
    auth: cachedAuth,
    timeout: 15_000,
    retryConfig: { retry: 1 },
  });
  return cachedSheetsClient;
}

/**
 * Transient Sheets failures (client timeout aborts, 5xx, dropped
 * connections) surface as thrown errors that would otherwise fail the whole
 * page load. Retry a few times with backoff before giving up.
 *
 * NOTE: 429 (rate limit) is deliberately NOT retried. Retrying a throttle
 * multiplies the flood exactly when the quota is exhausted; readers instead
 * fail fast and fall back to stale module-cache data (see isRateLimitError
 * usage in the readers below).
 */
export async function withSheetsRetry<T>(
  fn: () => Promise<T>,
  attempts = 3,
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      return await fn();
    } catch (error: unknown) {
      lastError = error;
      const message = error instanceof Error ? error.message : String(error);
      const status = readSheetsErrorStatus(error);
      const transient =
        /aborted|timed out|timeout|econnaborted|etimedout|econnreset|enotfound|socket hang up/i.test(
          message,
        ) ||
        (typeof status === "number" && status >= 500);

      if (!transient || attempt === attempts) throw error;
      // Backoff: ~400ms, ~1.2s between attempts.
      await new Promise((resolve) => setTimeout(resolve, 400 * attempt * attempt));
    }
  }
  throw lastError;
}

/** Extracts an HTTP status from a googleapis/Gaxios error shape. */
export function readSheetsErrorStatus(error: unknown): number | null {
  const rawCode = (error as { code?: unknown })?.code;
  const code = typeof rawCode === "string" ? Number(rawCode) : rawCode;
  if (typeof code === "number" && Number.isFinite(code)) return code;
  const status = (error as { response?: { status?: unknown } })?.response?.status;
  return typeof status === "number" ? status : null;
}

/** True when the error is a Sheets read-quota throttle (429). */
export function isRateLimitError(error: unknown): boolean {
  return readSheetsErrorStatus(error) === 429;
}

/**
 * In-process, cross-request cache for heavily-read tab rows (rounds, main
 * registration). React cache() only dedupes within a single request; this
 * module-level cache (mirroring the existing in-memory SSE emitter) makes
 * repeated visits and tab switches hit memory instead of the Sheets API.
 * Writers call invalidateTabCache(tabTitle) after every mutation so data
 * stays fresh; the TTL is only a backstop against a missed invalidation.
 */
const tabRowCacheTtlMs = 5 * 60_000;
const tabRowCache = new Map<string, { data: string[][]; ts: number }>();

export function parseTabTitle(range: string): string {
  const trimmed = range.trim();
  if (trimmed.startsWith("'")) {
    let i = 1;
    let out = "";
    while (i < trimmed.length) {
      if (trimmed[i] === "'") {
        if (trimmed[i + 1] === "'") {
          out += "'";
          i += 2;
          continue;
        }
        return out;
      }
      out += trimmed[i];
      i += 1;
    }
    return trimmed;
  }
  const bang = trimmed.indexOf("!");
  return bang === -1 ? trimmed : trimmed.slice(0, bang);
}

export function invalidateTabCache(tabTitle: string): void {
  for (const key of tabRowCache.keys()) {
    // Keys are namespaced as "spreadsheetId::range" — strip the prefix
    // before comparing, otherwise no entry ever matches (silent stale data).
    if (parseTabTitle(stripCacheNamespace(key)) === tabTitle) tabRowCache.delete(key);
  }
}

/** Strips the "spreadsheetId::" namespace from a row-cache key (pure). */
export function stripCacheNamespace(key: string): string {
  return key.split("::").pop() ?? key;
}

function rowCacheKey(spreadsheetId: string, key: string): string {
  // Namespaced per spreadsheet: MAIN and settings files must never alias
  // each other's cached ranges.
  return `${spreadsheetId}::${key}`;
}

function getTabCache(tabTitle: string, key: string, spreadsheetId: string): string[][] | null {
  const entry = tabRowCache.get(rowCacheKey(spreadsheetId, key));
  if (entry && Date.now() - entry.ts < tabRowCacheTtlMs) return entry.data;
  return null;
}

/**
 * Stale-while-throttled: when the Sheets read quota is exhausted (429),
 * serving minutes-old rows beats failing the whole page. Expired entries
 * stay in the map precisely so readers can fall back to them.
 */
function getStaleTabCache(key: string, spreadsheetId: string): string[][] | null {
  return tabRowCache.get(rowCacheKey(spreadsheetId, key))?.data ?? null;
}

function setTabCache(tabTitle: string, key: string, data: string[][], spreadsheetId: string): void {
  tabRowCache.set(rowCacheKey(spreadsheetId, key), { data, ts: Date.now() });
}

/**
 * Module-level registration-headers cache. readRegistrationHeaders previously
 * relied on React cache() alone (per-request, bypassed in dev), so every
 * Interviews load — plus every interview status action via
 * resolveInterviewColumn — cost a live API read.
 *
 * TTL is deliberately short (60s): the Interview-column auto-create path
 * mutates these headers from a file this module must not hook into, so TTL
 * (not invalidation) bounds staleness. The column already exists in
 * production, making that path dormant.
 */
const headersCacheTtlMs = 60_000;
const headersCache = new Map<string, { data: string[]; ts: number }>();

function headersCacheKey(spreadsheetId: string, tabTitle: string): string {
  return `${spreadsheetId}:${tabTitle}`;
}

export function invalidateRegistrationHeadersCache(spreadsheetId?: string, tabTitle?: string): void {
  if (spreadsheetId && tabTitle) {
    headersCache.delete(headersCacheKey(spreadsheetId, tabTitle));
    return;
  }
  headersCache.clear();
}

/**
 * In-memory metadata cache (tab list, settings). Mirrors the row cache above:
 * unstable_cache is bypassed during development rendering, so these reads must
 * survive across requests via a plain module-level map. Writers call the
 * matching invalidator after every mutation; TTL is only a backstop.
 */
const metaTtlMs = 5 * 60_000;

let tabsCache: { data: string[]; ts: number } | null = null;
let tabsCacheGen = 0;
let allTabsCache: { data: { title: string; sheetId: number }[]; ts: number } | null = null;
let settingsTabsCache: { data: { title: string; sheetId: number }[]; ts: number } | null = null;

export function invalidateTabsCache(): void {
  tabsCache = null;
  allTabsCache = null;
  settingsTabsCache = null;
  tabsCacheGen += 1;
}

/**
 * Settings spreadsheet (SystemUsers, Settings, InterviewAssignments,
 * FinalizedRounds). Split from the main data spreadsheet so operational
 * tabs live in their own file. Throws when unconfigured — never silently
 * fall back to MAIN, or settings reads/writes would hit the wrong file.
 */
export function getSettingsSpreadsheetId(): string {
  const id = process.env.SETTINGS_SPREADSHEET_ID;
  if (!id) throw new Error("SETTINGS_SPREADSHEET_ID missing in environment variables.");
  return id;
}



/**
 * Reads data from the Main Registration Sheet.
 * @param spreadsheetId The ID of the Google Spreadsheet
 * @returns 2D array of strings representing the rows
 */
/**
 * Direct (uncached, DB-bypassing) sheet fetch used by DB sync/refresh paths.
 * Strips the leading text-marker apostrophe exactly like the cached readers.
 */
export async function fetchSheetRowsDirect(spreadsheetId: string, range: string): Promise<string[][]> {
  const sheets = await getAuthClient();
  const response = await withSheetsRetry(() =>
    sheets.spreadsheets.values.get({
      spreadsheetId,
      range,
      valueRenderOption: "FORMATTED_VALUE",
    }),
  );
  const rows = (response.data.values as string[][]) || [];
  return rows.map((row) =>
    row.map((cell) => (typeof cell === "string" && cell.startsWith("'") ? cell.substring(1) : cell)),
  );
}

/**
 * Refresh one MAIN-spreadsheet tab's DB copy from Sheets (best-effort):
 * Form_Responses_1 → applicants, round tabs → enrollments. Settings tabs are
 * owned by their stores and skipped here.
 */
export async function syncSheetTabToDb(tabTitle: string): Promise<void> {
  const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
  if (!spreadsheetId) return;
  if (normalizeTabKey(tabTitle) === "formresponses1") {
    const headers = (await fetchSheetRowsDirect(spreadsheetId, `'Form_Responses_1'!A1:ZZ1`))[0] ?? [];
    const rows = await fetchSheetRowsDirect(spreadsheetId, `'Form_Responses_1'!A2:ZZ`);
    await saveDbRegistration(headers, rows);
    return;
  }
  if (isSystemTab(tabTitle)) return;
  const rows = await fetchSheetRowsDirect(spreadsheetId, `'${tabTitle}'!A:ZZ`);
  if (rows.length > 0) await saveDbRound(tabTitle, rows);
}

export const readMainRegistrationSheet = cache(
  async (spreadsheetId: string): Promise<string[][]> => {
    const tabTitle = "Form_Responses_1"; // Hardcoded to avoid extra metadata API call
    const key = `'${tabTitle}'!A2:ZZ`;

    const cached = getTabCache(tabTitle, key, spreadsheetId);
    if (cached) return cached;

    // DB-primary: serve the synced applicants copy when populated.
    try {
      const dbReg = await getDbRegistration();
      if (dbReg && dbReg.rows.length > 0) {
        setTabCache(tabTitle, key, dbReg.rows, spreadsheetId);
        return dbReg.rows;
      }
    } catch {
      /* DB unavailable — fall through to Sheets */
    }

    try {
      const sheets = await getAuthClient();

      const response = await withSheetsRetry(() =>
        sheets.spreadsheets.values.get({
          spreadsheetId,
          range: key,
          valueRenderOption: "FORMATTED_VALUE",
        }),
      );
      const rows = (response.data.values as string[][]) || [];
      
      // Strip leading apostrophes
      const stripped = rows.map(row => 
        row.map(cell => {
          if (typeof cell === 'string' && cell.startsWith("'")) {
            return cell.substring(1);
          }
          return cell;
        })
      );

      setTabCache(tabTitle, key, stripped, spreadsheetId);
      // Populate-through: keep the DB copy current on every Sheets read.
      if (stripped.length > 0) {
        void saveDbRegistration(null, stripped).catch((e) =>
          console.error("Failed to mirror registration rows to DB:", e),
        );
      }
      return stripped;
    } catch (error: unknown) {
      console.error("Sheets Fetch Error:", error);
      // Throttled but have last-known rows: serve them instead of an
      // empty page. Any other error still degrades to [].
      if (isRateLimitError(error)) {
        const stale = getStaleTabCache(key, spreadsheetId);
        if (stale) return stale;
      }
      return [];
    }
  }
);

/**
 * Reads the header row of the Main Registration Sheet.
 * Module-cached across requests (see headersCacheTtlMs); stale headers are
 * served while throttled.
 * @param spreadsheetId The ID of the Google Spreadsheet
 * @returns 1D array of header column names
 */
export const readRegistrationHeaders = cache(
  async (spreadsheetId: string, tabTitle = 'Form_Responses_1'): Promise<string[]> => {
    const key = headersCacheKey(spreadsheetId, tabTitle);
    const fresh = headersCache.get(key);
    if (fresh && Date.now() - fresh.ts < headersCacheTtlMs) return fresh.data;

    // DB-primary (registration tab only).
    if (normalizeTabKey(tabTitle) === "formresponses1") {
      try {
        const dbReg = await getDbRegistration();
        if (dbReg && dbReg.headers.length > 0) {
          headersCache.set(key, { data: dbReg.headers, ts: Date.now() });
          return dbReg.headers;
        }
      } catch {
        /* DB unavailable — fall through to Sheets */
      }
    }

    try {
      const sheets = await getAuthClient();

      const response = await withSheetsRetry(() =>
        sheets.spreadsheets.values.get({
          spreadsheetId,
          range: `'${tabTitle}'!A1:ZZ1`,
          valueRenderOption: "FORMATTED_VALUE",
        }),
      );
      const headers = (response.data.values?.[0] as string[] | undefined) || [];
      headersCache.set(key, { data: headers, ts: Date.now() });
      if (normalizeTabKey(tabTitle) === "formresponses1" && headers.length > 0) {
        void saveDbRegistrationHeaders(headers).catch((e) =>
          console.error("Failed to mirror registration headers to DB:", e),
        );
      }
      return headers;
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      console.error("Error reading registration headers:", errorMessage);
      if (isRateLimitError(error)) {
        const stale = headersCache.get(key)?.data;
        if (stale) return stale;
      }
      return [];
    }
  }
);

/**
 * Reads data from a specific Course Sheet (roster, attendance, grades).
 * @param spreadsheetId The ID of the Google Spreadsheet
 * @param range The range to read (e.g., "Python Basics!A:Z")
 * @returns 2D array of strings representing the rows
 */
export const readCourseSheet = cache(async (spreadsheetId: string, range: string): Promise<string[][]> => {
  const tabTitle = parseTabTitle(range);

  const cached = getTabCache(tabTitle, range, spreadsheetId);
  if (cached) return cached;

  // DB-primary for round tabs in the MAIN spreadsheet: serve the synced
  // enrollments copy, sliced to the requested row window.
  const isMainSheet = spreadsheetId === process.env.MAIN_SPREADSHEET_ID;
  if (isMainSheet && !isSystemTab(tabTitle) && normalizeTabKey(tabTitle) !== "formresponses1") {
    try {
      const dbRound = await getDbRound(tabTitle);
      if (dbRound && dbRound.headers.length > 0) {
        const all = [dbRound.headers, ...dbRound.rows];
        const afterBang = range.slice(range.indexOf("!") + 1);
        const rowNums = afterBang.match(/\d+/g)?.map(Number) ?? [];
        const startRow = rowNums[0] && rowNums[0] >= 1 ? rowNums[0] : 1;
        const endRow = rowNums[1] && rowNums[1] >= startRow ? rowNums[1] : undefined;
        const sliced = all.slice(startRow - 1, endRow);
        setTabCache(tabTitle, range, sliced, spreadsheetId);
        return sliced;
      }
    } catch {
      /* DB unavailable — fall through to Sheets */
    }
  }

  try {
    const sheets = await getAuthClient();
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range,
      valueRenderOption: "FORMATTED_VALUE", // To ensure strings stay as strings where possible
    });
    
    const rows = (response.data.values as string[][]) || [];
    
    // Strip leading apostrophes for Data Manager display
    const stripped = rows.map(row => 
      row.map(cell => {
        if (typeof cell === 'string' && cell.startsWith("'")) {
          return cell.substring(1);
        }
        return cell;
      })
    );

    setTabCache(tabTitle, range, stripped, spreadsheetId);
    // Populate-through for round tabs (full-tab reads starting at row 1 only,
    // so data-only slices are never mistaken for header+rows).
    const rangeStartRow = Number(range.slice(range.indexOf("!") + 1).match(/\d+/)?.[0] ?? 1);
    if (
      isMainSheet &&
      !isSystemTab(tabTitle) &&
      normalizeTabKey(tabTitle) !== "formresponses1" &&
      stripped.length > 0 &&
      rangeStartRow === 1
    ) {
      void saveDbRound(tabTitle, stripped).catch((e) =>
        console.error("Failed to mirror round rows to DB:", e),
      );
    }
    return stripped;
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error("Error reading from Course Sheet:", errorMessage);
    // Throttled but have last-known rows: serve them so round pages keep
    // rendering instead of going blank mid-crunch.
    if (isRateLimitError(error)) {
      const stale = getStaleTabCache(range, spreadsheetId);
      if (stale) return stale;
    }
    return [];
  }
});

/**
 * Allocates students to a specific round in the MAIN_SPREADSHEET_ID.
 */
export async function allocateToRound(roundName: string, studentData: (string | number | boolean)[][]) {
  try {
    const sheets = await getAuthClient();
    const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
    if (!spreadsheetId) throw new Error("MAIN_SPREADSHEET_ID is missing.");

    // Check if the tab exists using the cached function
    const tabs = await getAllTabsWithIds();
    const tabExists = tabs.some(tab => tab.title === roundName);

    let isNewSheet = false;
    let newSheetId = 0;

    if (!tabExists) {
      isNewSheet = true;
      const response = await sheets.spreadsheets.batchUpdate({
        spreadsheetId,
        requestBody: {
          requests: [
            {
              addSheet: {
                properties: {
                  title: roundName,
                  gridProperties: {
                    frozenRowCount: 1,
                  }
                },
              },
            },
          ],
        },
      });
      newSheetId = response.data.replies?.[0]?.addSheet?.properties?.sheetId || 0;
      invalidateTabsCache();
    }

    if (isNewSheet) {
      const formTab = tabs.find((t) => t.title.toLowerCase().replace(/[\s_]+/g, "") === "formresponses1");
      const mainTabTitle = formTab?.title || "Form_Responses_1";
      const baseHeaders = [...(await readRegistrationHeaders(spreadsheetId, mainTabTitle))];
      while (baseHeaders.length < 14) {
        baseHeaders.push("");
      }
      const finalHeaders = [
        ...baseHeaders.slice(0, 14),
        // Strict classroom init: exactly one day, one task, plus the
        // permanent Bonus / Project / Quiz columns (in this order).
        "Day 1",
        "Task 1",
        "Bonus", "Project", "Quiz"
      ];

      if (finalHeaders.length > 0) {
        await sheets.spreadsheets.values.update({
          spreadsheetId,
          range: `'${roundName}'!A1`,
          valueInputOption: "USER_ENTERED",
          requestBody: { values: [finalHeaders] }
        });

        if (newSheetId !== 0) {
          await sheets.spreadsheets.batchUpdate({
            spreadsheetId,
            requestBody: {
              requests: [
                {
                  repeatCell: {
                    range: {
                      sheetId: newSheetId,
                      startRowIndex: 0,
                      endRowIndex: 1,
                    },
                    cell: {
                      userEnteredFormat: {
                        textFormat: { bold: true },
                        backgroundColor: { red: 0.9, green: 0.9, blue: 0.9 }
                      },
                    },
                    fields: "userEnteredFormat(textFormat,backgroundColor)",
                  },
                },
              ],
            },
          });
        }
      }
    }

    // Sanitize student data to prevent trailing columns (like Interview/Round) from bleeding into Day/Task cells
    const sanitizedStudentData = studentData.map(row => {
      const sanitizedRow = row.slice(0, 14);
      // Pad with empty strings if the original row was somehow shorter than 14 columns
      while (sanitizedRow.length < 14) {
        sanitizedRow.push("");
      }
      return sanitizedRow;
    });

    // Default classroom values: Day 1 => Not Present, Task 1 / Bonus /
    // Project / Quiz => empty. New sheets use the strict 5-column layout;
    // pre-existing sheets keep their own header width with Not Present placed
    // under each Day-1-style column so old (Day 1..5) rooms stay aligned.
    let extrasTemplate: string[];
    if (isNewSheet) {
      extrasTemplate = ["Not Present", "", "", "", ""];
    } else {
      try {
        const headerResp = await sheets.spreadsheets.values.get({
          spreadsheetId,
          range: `'${roundName}'!A1:ZZ1`,
          valueRenderOption: "FORMATTED_VALUE",
        });
        const headers = (headerResp.data.values?.[0] as string[] | undefined) || [];
        const extraCount = Math.max(headers.length - 14, 0);
        extrasTemplate = Array.from({ length: extraCount }, (_, i) => {
          const h = String(headers[14 + i] || "").toLowerCase().trim();
          // First day column defaults to Not Present; everything else empty.
          return h === "day 1" || h === "day1" || h === "attendance day 1" ? "Not Present" : "";
        });
      } catch {
        extrasTemplate = [];
      }
    }
    const safeCell = (val: string | number | boolean) => {
      if (typeof val === "string") {
        const stripped = val.replace(/^[\s\u0000-\u001F\uFEFF\u200B]+/, "");
        if (val.startsWith("'")) return "'" + val;
        if (/^\d{10,}$/.test(val)) return "'" + val;
        if (/^[=+@\t\r\n]/.test(val) || /^[=+@]/.test(stripped)) return "'" + val;
        if (stripped.startsWith("-") && !/^-\d+(\.\d+)?$/.test(stripped)) return "'" + val;
      }
      return val;
    };
    const rowsToAppend = sanitizedStudentData.map((row) =>
      [...row, ...extrasTemplate].map(safeCell),
    );

    // Append the studentData to the specific round tab
    await sheets.spreadsheets.values.append({
      spreadsheetId,
      range: `'${roundName}'!A1`,
      valueInputOption: "USER_ENTERED",
      insertDataOption: "INSERT_ROWS",
      requestBody: { values: rowsToAppend },
    });
    invalidateTabCache(roundName);

    // Keep the DB enrollment copy current (best-effort).
    await syncSheetTabToDb(roundName).catch((e) =>
      console.error("Failed to mirror allocated round rows to DB:", e),
    );
    return { success: true };
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error("Error allocating to round:", errorMessage);
    throw new Error("Failed to allocate to round. Check console for details.");
  }
}

/**
 * Gets all tab names from the Main spreadsheet, excluding the
 * 'Form_Responses_1' master tab by name (never by position — tab order
 * shifts whenever tabs are added/removed). Everything else is returned;
 * callers apply filterRoundTabs() to drop operational tabs.
 * Cached across requests (module cache); invalidated when round tabs are
 * created/removed.
 */
let tabsRefreshInFlight: Promise<string[]> | null = null;

async function fetchMainSheetTabsFromSheets(expectedGen?: number): Promise<string[]> {
  try {
    const sheets = await getAuthClient();
    const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
    if (!spreadsheetId) return [];

    const spreadsheet = await sheets.spreadsheets.get({ spreadsheetId });
    const tabs = spreadsheet.data.sheets || [];

    // Exclude the master tab by normalized name so reordered/renumbered
    // tab positions can never hide a real round or leak Form_Responses_1.
    const result = tabs
      .map(tab => tab.properties?.title || "")
      .filter(title => title && normalizeTabKey(title) !== "formresponses1");

    // DB-primary: rounds known to the DB stay listed even if their backup
    // tab has not been pushed to Sheets yet.
    try {
      const dbRounds = await listDbRounds();
      for (const r of dbRounds) if (!result.includes(r)) result.push(r);
    } catch {
      /* DB unavailable — Sheets list only */
    }

    if (expectedGen === undefined || expectedGen === tabsCacheGen) {
      tabsCache = { data: result, ts: Date.now() };
    }
    return result;
  } catch (error) {
    console.error("Error getting main sheet tabs:", error);
    return [];
  }
}

function refreshMainSheetTabsInBackground(): void {
  if (tabsRefreshInFlight) return;
  const gen = tabsCacheGen;
  tabsRefreshInFlight = fetchMainSheetTabsFromSheets(gen).finally(() => {
    tabsRefreshInFlight = null;
  });
}

/** Direct Sheets fetch for intake/migration paths that must see brand-new Sheets tabs. */
export async function getMainSheetTabsDirect(): Promise<string[]> {
  return fetchMainSheetTabsFromSheets();
}

export const getMainSheetTabs = cache(
  async (): Promise<string[]> => {
    if (tabsCache && Date.now() - tabsCache.ts < metaTtlMs) return tabsCache.data;
    // DB-first: return known DB rounds immediately without blocking on Google API.
    try {
      const dbRounds = await listDbRounds();
      if (dbRounds.length > 0) {
        tabsCache = { data: dbRounds, ts: Date.now() };
        refreshMainSheetTabsInBackground();
        return dbRounds;
      }
    } catch {
      /* DB unavailable — fall through to Sheets */
    }
    return fetchMainSheetTabsFromSheets();
  }
);

export const getAllTabsWithIds = cache(
  async (): Promise<{title: string, sheetId: number}[]> => {
    if (allTabsCache && Date.now() - allTabsCache.ts < metaTtlMs) return allTabsCache.data;
    try {
      const sheets = await getAuthClient();
      const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
      if (!spreadsheetId) return [];

      const spreadsheet = await sheets.spreadsheets.get({ spreadsheetId });
      const tabs = spreadsheet.data.sheets || [];

      const result = tabs.map(tab => ({
        title: tab.properties?.title || "",
        sheetId: tab.properties?.sheetId || 0
      })).filter(t => t.title);

      allTabsCache = { data: result, ts: Date.now() };
      return result;
    } catch (error) {
      console.error("Error getting all tabs with ids:", error);
      return [];
    }
  }
);

export const getSettingsTabsWithIds = cache(
  async (): Promise<{title: string, sheetId: number}[]> => {
    if (settingsTabsCache && Date.now() - settingsTabsCache.ts < metaTtlMs) return settingsTabsCache.data;
    try {
      const sheets = await getAuthClient();
      const spreadsheetId = getSettingsSpreadsheetId();

      const spreadsheet = await sheets.spreadsheets.get({ spreadsheetId });
      const tabs = spreadsheet.data.sheets || [];

      const result = tabs.map(tab => ({
        title: tab.properties?.title || "",
        sheetId: tab.properties?.sheetId || 0
      })).filter(t => t.title);

      settingsTabsCache = { data: result, ts: Date.now() };
      return result;
    } catch (error) {
      console.error("Error getting settings tabs with ids:", error);
      return [];
    }
  }
);

/**
 * System/operational tabs that must never appear as classroom rounds or be
 * assignable as rounds. Compared on a normalized key (lowercase, no
 * spaces/underscores) so naming variants can't leak through, while real
 * rounds like "Settings R1" can never false-match.
 */
const SYSTEM_TAB_KEYS = new Set([
  "systemusers",
  "settings",
  "formresponses1",
  "interviewassignments",
  "finalizedrounds",
  "roundsettings",
  "courses",
  "quizdefinitions",
  "quizsections",
  "quizquestions",
  "quizvariants",
  "coursequizzes",
  "examattempts",
  "examappeals",
  "sitesettings",
  "certificates",
  "activitylog",
  "interviewslots",
]);

export function normalizeTabKey(title: string): string {
  return String(title || "")
    .toLowerCase()
    .replace(/[\s_]+/g, "");
}

export function isSystemTab(title: string): boolean {
  return SYSTEM_TAB_KEYS.has(normalizeTabKey(title));
}

/** Tab titles usable as classroom rounds (system tabs filtered out). */
export function filterRoundTabs(titles: string[]): string[] {
  return titles.filter((t) => !isSystemTab(t));
}

export async function updateSheetRow(tabName: string, rowNumber: number, rowData: (string|number|boolean)[], spreadsheetId?: string) {
  const sheets = await getAuthClient();
  const targetId = spreadsheetId || process.env.MAIN_SPREADSHEET_ID;
  if (!targetId) throw new Error("Missing MAIN_SPREADSHEET_ID (or pass a settings spreadsheet ID)");
  
  const { asSheetText } = await import("@/lib/validators");
  const processedRowData = rowData.map((val) =>
    typeof val === "string" ? asSheetText(val) : val,
  );

  const endCol = getColumnLetter(Math.max(0, processedRowData.length - 1));
  const range = `'${tabName}'!A${rowNumber}:${endCol}${rowNumber}`;

  await sheets.spreadsheets.values.update({
    spreadsheetId: targetId,
    range,
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [processedRowData] },
  });
  // Keep the DB copy current (MAIN sheet tabs only; best-effort).
  if (targetId === process.env.MAIN_SPREADSHEET_ID) {
    await syncSheetTabToDb(tabName).catch((e) =>
      console.error("Failed to mirror sheet row to DB:", e),
    );
  }
  return { success: true };
}

export async function deleteSheetRow(sheetId: number, startIndex: number, spreadsheetId?: string) {
  const sheets = await getAuthClient();
  const targetId = spreadsheetId || process.env.MAIN_SPREADSHEET_ID;
  if (!targetId) throw new Error("Missing MAIN_SPREADSHEET_ID (or pass a settings spreadsheet ID)");

  await sheets.spreadsheets.batchUpdate({
    spreadsheetId: targetId,
    requestBody: {
      requests: [
        {
          deleteDimension: {
            range: {
              sheetId: sheetId,
              dimension: "ROWS",
              startIndex: startIndex,
              endIndex: startIndex + 1,
            }
          }
        }
      ]
    }
  });
  return { success: true };
}

export async function addSheetRow(tabName: string, rowData: (string|number|boolean)[], spreadsheetId?: string) {
  const sheets = await getAuthClient();
  const targetId = spreadsheetId || process.env.MAIN_SPREADSHEET_ID;
  if (!targetId) throw new Error("Missing MAIN_SPREADSHEET_ID (or pass a settings spreadsheet ID)");

  const { asSheetText } = await import("@/lib/validators");
  const processedRowData = rowData.map((val) =>
    typeof val === "string" ? asSheetText(val) : val,
  );

  await sheets.spreadsheets.values.append({
    spreadsheetId: targetId,
    range: `'${tabName}'!A1`,
    valueInputOption: "USER_ENTERED",
    insertDataOption: "INSERT_ROWS",
    requestBody: { values: [processedRowData] },
  });
  // Keep the DB copy current (MAIN sheet tabs only; best-effort).
  if (targetId === process.env.MAIN_SPREADSHEET_ID) {
    await syncSheetTabToDb(tabName).catch((e) =>
      console.error("Failed to mirror appended sheet row to DB:", e),
    );
  }
  return { success: true };
}
export async function updateRoundStatuses(roundName: string, payload: { rowNumber: number }[]) {
  const sheets = await getAuthClient();
  const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
  if (!spreadsheetId) throw new Error("Missing MAIN_SPREADSHEET_ID");

  const tabTitle = 'Form_Responses_1';

  const headerRes = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: `'${tabTitle}'!A1:ZZ1`
  });
  const headers = headerRes.data.values?.[0] || [];
  let colIndex = headers.findIndex(h => String(h).toLowerCase().trim() === "round");
  
  if (colIndex === -1) {
    colIndex = headers.length; 
    const colLetter = getColumnLetter(colIndex);
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range: `'${tabTitle}'!${colLetter}1`,
      valueInputOption: "USER_ENTERED",
      requestBody: { values: [["Round"]] }
    });
    invalidateRegistrationHeadersCache(spreadsheetId, tabTitle);
    invalidateTabCache(tabTitle);
  }

  const colLetter = getColumnLetter(colIndex);

  const safeRoundName = asSheetText(roundName);
  const data = payload.map(p => ({
    range: `'${tabTitle}'!${colLetter}${p.rowNumber}`,
    values: [[safeRoundName]]
  }));

  if (data.length > 0) {
    await sheets.spreadsheets.values.batchUpdate({
      spreadsheetId,
      requestBody: {
        valueInputOption: "RAW",
        data
      }
    });
  }
  // Keep the DB registration copy current (best-effort).
  await syncSheetTabToDb(tabTitle).catch((e) =>
    console.error("Failed to mirror round statuses to DB:", e),
  );
}

export function getColumnLetter(colIndex: number) {
  let temp, letter = '';
  while (colIndex >= 0) {
    temp = colIndex % 26;
    letter = String.fromCharCode(temp + 65) + letter;
    colIndex = Math.floor(colIndex / 26) - 1;
  }
  return letter;
}

export async function insertRoundColumn(sheetId: number, tabName: string, insertIndex: number, newHeaderText: string) {
  const sheets = await getAuthClient();
  const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
  if (!spreadsheetId) throw new Error("Missing MAIN_SPREADSHEET_ID");

  // Insert the column dimension
  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: {
      requests: [
        {
          insertDimension: {
            range: {
              sheetId: sheetId,
              dimension: "COLUMNS",
              startIndex: insertIndex,
              endIndex: insertIndex + 1,
            },
            inheritFromBefore: true,
          }
        }
      ]
    }
  });

  // Update the header text for the newly inserted column
  const colLetter = getColumnLetter(insertIndex);
  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: `'${tabName}'!${colLetter}1`,
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [[newHeaderText]] }
  });
  
  return { success: true };
}

export async function removeRoundColumn(sheetId: number, deleteIndex: number) {
  const sheets = await getAuthClient();
  const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
  if (!spreadsheetId) throw new Error("Missing MAIN_SPREADSHEET_ID");

  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: {
      requests: [
        {
          deleteDimension: {
            range: {
              sheetId: sheetId,
              dimension: "COLUMNS",
              startIndex: deleteIndex,
              endIndex: deleteIndex + 1,
            }
          }
        }
      ]
    }
  });
  return { success: true };
}

