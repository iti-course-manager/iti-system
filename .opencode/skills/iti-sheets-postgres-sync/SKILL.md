---
name: iti-sheets-postgres-sync
description: Google Sheets ↔ DB sync rules for ITI Course Manager — Form intake is Sheets-source, DB is source of truth, Sheets backup must never overwrite intake tabs. Use when touching cron sync, migration, sheets writes, or registration ingestion.
---

# Sheets ↔ DB Sync (this repo — invariants)

Source of truth: **DB** (LokiJS or Postgres per `DATA_BACKEND`). Google Sheets is a dual-written **backup mirror**, except form intake.

## Hard invariants (do not break)
1. Google Form submissions land in Sheets (`Form_Responses_1` + round tabs) and are **ingested into DB only** (`syncSheetsSourceToDb()` in `lib/db/migrate.ts`).
2. **Never overwrite `Form_Responses_1` or round tabs from DB.** `syncAllFromDbToSheets()` backs up settings/other tabs only.
3. Round tab titles are foreign keys — never rename a live round tab.
4. Big writes go through `lib/sheetsWriteQueue.ts` (~50/min); cron sync is DB-backed with idempotency key + lease/retry (`lib/server/syncJobStore.ts`, `app/api/cron/sync/route.ts`).
5. Settings spreadsheet is separate (`SETTINGS_SPREADSHEET_ID` via `getSettingsSpreadsheetId()` — never fall back to MAIN). There is no `Settings` tab.
6. Sheet reads use `FORMATTED_VALUE`; leading `'` markers are stripped on read / re-added on write (`addSheetRow`/`asSheetText`) so phones/National IDs survive as text. Dates are DD/MM/YYYY (`lib/dates.ts`) — never `new Date()` on sheet timestamps.
7. `deleteDimension` is 0-based: sheet row N → `startIndex: N-1`.

## Verify
- `npm test` green; confirm no write path targets `Form_Responses_1`/round tabs from DB.
