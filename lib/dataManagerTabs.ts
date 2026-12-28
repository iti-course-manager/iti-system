/**
 * Data Manager tab classification (P6) — pure, import-clean.
 *
 * Exposes EVERY main + settings tab. Per tab we mark source, spreadsheet,
 * read-only vs editable. Read-only = system tab OR settings tab; only
 * main-sheet tabs (Form_Responses_1 + round tabs) are editable. The
 * server re-enforces read-only; this is the shared source of truth.
 */

export const MAIN_REGISTRATION_TAB = "Form_Responses_1";

/** Settings-file tabs (SETTINGS_SPREADSHEET_ID). Read-only in Data Manager. */
export const SETTINGS_TABS = [
  "SystemUsers",
  "InterviewAssignments",
  "FinalizedRounds",
  "RoundSettings",
  "ActivityLog",
  "Courses",
  "QuizDefinitions",
  "QuizSections",
  "QuizQuestions",
  "QuizVariants",
  "CourseQuizzes",
  "ExamAttempts",
  "ExamAppeals",
  "SiteSettings",
  "Certificates",
  "InterviewSlots",
] as const;

export type TabSource = "main" | "settings";

export type DataManagerTab = {
  title: string;
  sheetId: number;
  source: TabSource;
  spreadsheetId: string;
  readOnly: boolean;
};

/** Danger-zone token: caller must echo this for bulk destructive ops. */
export const DANGER_ZONE_ACK = "CONFIRM_DANGER_ZONE";

export function isDangerZoneConfirmed(confirmDanger: unknown, token: unknown): boolean {
  return confirmDanger === true && token === DANGER_ZONE_ACK;
}

/** Settings tabs + system tabs are read-only; main-sheet tabs editable. */
export function isReadOnlyTab(source: TabSource, title: string, isSystemTab: (t: string) => boolean): boolean {
  if (source === "settings") return true;
  return isSystemTab(title);
}

export function isEditableTab(tab: Pick<DataManagerTab, "readOnly">): boolean {
  return !tab.readOnly;
}

/** All tabs exposed: main first, then settings; dedupe by source+title. */
export function mergeTabs(
  main: { title: string; sheetId: number }[],
  settings: { title: string; sheetId: number }[],
  mainSpreadsheetId: string,
  settingsSpreadsheetId: string,
  isSystemTab: (t: string) => boolean,
): DataManagerTab[] {
  const out: DataManagerTab[] = [];
  const seen = new Set<string>();
  for (const t of main) {
    const key = `main::${t.title}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ title: t.title, sheetId: t.sheetId, source: "main", spreadsheetId: mainSpreadsheetId, readOnly: isReadOnlyTab("main", t.title, isSystemTab) });
  }
  for (const t of settings) {
    const key = `settings::${t.title}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ title: t.title, sheetId: t.sheetId, source: "settings", spreadsheetId: settingsSpreadsheetId, readOnly: true });
  }
  return out;
}
