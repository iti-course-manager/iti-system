# Data sources

> Purpose: document the two Google Sheets that back the application, without
> committing live IDs to a public repository. Actual values live only in
> `.env.local` (untracked).

## The two spreadsheets

| Env var | Purpose | Money tabs |
|---------|---------|------------|
| `MAIN_SPREADSHEET_ID` | Applicant master + round (classroom) data. Written by the Google Form. | `Form_Responses_1`, one tab per round |
| `SETTINGS_SPREADSHEET_ID` | Operational metadata and accounts. Written by the app only. | `SystemUsers`, `InterviewAssignments`, `FinalizedRounds`, `RoundSettings`, `ManualTasks`, `Announcements`, `AnnouncementReads`, plus spec tabs (`Courses`, `QuizDefinitions`, `QuizQuestions`, `CourseQuizzes`, `ExamAttempts`, `Certificates`). Chat (`chat_channels/messages/reads`) is DB-only (not Sheets-backed). |

Resolved via `getSettingsSpreadsheetId()` (never falls back to MAIN) and the
main-sheet helpers in `lib/googleSheets.ts`.

## The form is the writer

- `Form_Responses_1` rows are owned by the Google Form. The app reads them live
  (short-TTL `cache()`) and never owns the submission rows.
- The app writes only computed/derived columns on demand: `Interview`,
  `Round`, `Final Status` (and, if absent after migration M3, a computed
  `National ID` column). It never overwrites a form-owned column.
- "Read immediately" means: no daily snapshot, no manual sync step. New
  submissions appear on the next page read.

## Fake mirror — not required (locked 2026-12-02)

The user confirmed the two live files (main + settings) are enough. **No
separate fake-data mirror will be built.**

If a demo/test mirror is ever needed later:

1. Copy the tab structure (names + headers) from the live files — never the
   PII-bearing rows.
2. Seed it with a sanitized generator kept in `%TEMP%`, run, verify, delete.
3. Point a non-production `.env.local` at the mirror; never use it in prod.
4. Do not commit the mirror's ID or link.

## Rules

- **Never commit live IDs or links to tracked files.** The repository is
  public. Keep them in `.env.local` only.
- The settings spreadsheet is required; a missing
  `SETTINGS_SPREADSHEET_ID` is a hard failure, not a fallback to MAIN.
- A header-contract health check should flag missing required columns instead
  of silently reading shifted data.

## Verification log

- **2026-12-02** — user supplied the live links. Both matched the values
  already present in `.env.local` (`MAIN_SPREADSHEET_ID` = `17XAW…`,
  `SETTINGS_SPREADSHEET_ID` = `1rqIgz…`; full IDs redacted here on purpose).
  Area 1 "source of truth" config is therefore already correct. No fake mirror
  will be built (user confirmed two live files are enough).
