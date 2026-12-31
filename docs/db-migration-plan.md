# DB Migration Plan — ITI Course Manager

**Status:** SUPERSEDED (2026-12-31) — implemented as env-gated **Postgres/Drizzle** (`DATA_BACKEND=postgres`, `lib/server/db/*`, `docker-compose.dev.yml`) with LokiJS retained as the default; the SQLite recommendation below was not adopted. Kept as historical plan.

**Proposed architecture:** Keep Google Sheets as a synchronized mirror, but make a **normal database** the single source of truth for all live reads and writes. A bidirectional sync (manual button + periodic 2:00 AM job) keeps Sheets in sync. Admin & system_admin only control the sync.

---

## 1. Database choice (selected for you)

| Pick | Reason |
|------|--------|
| **SQLite** (via `better-sqlite3` + `sql.js` fallback, or a lightweight server) | Zero external hosting needed — lives as a file in the repo, works on Windows/macOS/Linux, no separate server process, ACID transactions, full SQL, backups = copy the file. |
| **Alternative:** PostgreSQL | If you already have a host (Railway, Supabase, Neon, AWS RDS), swap the driver later. The plan abstracts the data layer so the DB engine can change without rewriting business logic. |

**Recommendation:** Start with **SQLite** — it requires no infrastructure, no secrets beyond a file path, and gives you "normal database" speed immediately. You can migrate to PostgreSQL later by only changing the data-access layer.

Hosted where: **inside the project** (e.g. `./data/iti.db` — gitignored, backed up with deployments). No cloud account required.

---

## 2. Data flow (both directions, admin only)

```
┌─────────────┐      sync (manual button)       ┌──────────────┐
│   DATABASE  │  <=============================>  │ GOOGLE SHEET │
│  (source of │      sync (2:00 AM job)           │   (mirror)   │
│   truth)    │                                   │              │
└─────────────┘                                   └──────────────┘
        ▲                                               ▲
  reads & writes (all features)                  view-only for most users
  (fast, no API quota)                            (backup / reporting)
```

- **All feature reads/writes** (auth, interviews, classroom, grades, quizzes, exams, certificates, activity log) → **Database** (fast, no Sheets API quota/lag).
- **Sheets** becomes a read-only mirror for most users.
- **Bidirectional sync** (DB → Sheets AND Sheets → DB) gated to `admin` + `system_admin`:
  - **"Push to Sheets" button** — on-demand, exports current DB state to Sheets.
  - **"Pull from Sheets" button** — on-demand, imports Sheets state into DB (useful if someone edited the sheet directly).
  - **Periodic job** — every day at **2:00 AM** (server time), automatically push DB → Sheets.
- Only `admin` and `system_admin` can trigger sync or view the sync status.

---

## 3. Files to touch (implementation map)

### New files
| File | Purpose |
|------|---------|
| `lib/db.ts` | Database connection pool/singleton + schema initialization (SQLite). |
| `lib/db/schema.sql` | DDL for all tables (users, interviews, classroom rows, grades, quizzes, exams, certificates, activity log, sync metadata). |
| `lib/db/migrate.ts` | One-time migration runner (reads existing Sheets, seeds the DB). |
| `lib/db/sync.ts` | Bidirectional sync logic (DB→Sheets, Sheets→DB), conflict resolution, dry-run report. |
| `lib/db/sync-job.ts` | Cron/interval job for the 2:00 AM automatic push. |
| `app/(dashboard)/db-sync/page.tsx` | Admin page: sync status, last-sync timestamp, manual push/pull buttons, job logs. |
| `app/(dashboard)/db-sync/actions.ts` | `"use server"` actions: `pushToSheetsAction`, `pullFromSheetsAction`, `runSyncJobAction` (admin/system_admin gated). |

### Modified files
| File | Change |
|------|--------|
| `lib/googleSheets.ts` | Keep existing readers (used by sync logic + fallback). No feature code imports it directly anymore. |
| `lib/users.ts` | Read/write users from DB instead of Sheets `SystemUsers` tab. |
| `lib/interviewAssignments.ts` | DB-backed. |
| `lib/roundSettingsStore.ts` | DB-backed. |
| `lib/courseQuizStore.ts` | DB-backed. |
| `lib/examAttemptStore.ts` | DB-backed. |
| `lib/certificateStore.ts` | DB-backed. |
| `lib/activityLogStore.ts` | DB-backed. |
| `lib/auth.ts` (next-auth) | Verify credentials against DB `users` table instead of Sheets. |
| `lib/session.ts` | Session payload unchanged (email, role, assignedRounds, name). |
| `proxy.ts` | Middleware unchanged (still gates routes by role). |
| Every server action in `app/(dashboard)/*/actions.ts` | Switch from `googleSheets` calls to `lib/db` calls. |
| `.env.local` / `.env.example` | Add `DATABASE_URL` (or `SQLITE_PATH`), keep `GOOGLE_*` for sync only. |
| `.ai-sync/ACTIVE_STATE.md` + `.ai-sync/CHANGELOG.md` + `ARCHITECTURE.md` | Record the data-layer change. |

**Affected feature folders:** `admin/`, `users/`, `interviews/`, `quizzes/`, `classroom/`, `grades/`, `profile/`, `student-portal/`, `students/monitor/`, `data-manager/`, `api/`.

---

## 4. Schema (canonical, one table per Sheets tab)

| Sheets tab | DB table | Key columns |
|------------|----------|-------------|
| `SystemUsers` | `users` | `email` (PK), `password_hash`, `role`, `assigned_rounds` (JSON), `reset_token`, `token_expiry`, `name`, `phone`, `national_id`, `avatar`, `theme`, `animations_enabled`, `accent_color` |
| `InterviewAssignments` | `interview_assignments` | `id`, `course`, `start_date`, `end_date`, `university`, `faculty`, `instructors` (JSON), `created_by`, `created_at` |
| `RoundSettings` | `round_settings` | `round` (PK), `settings_json` (JSON), `updated_at`, `updated_by` |
| `FinalizedRounds` | `finalized_rounds` | `round` (PK), `finalized_at`, `finalized_by`, `weights_json` (JSON) |
| `ActivityLog` | `activity_log` | `id`, `timestamp`, `actor_email`, `type`, `round`, `course`, `detail` |
| `Form_Responses_1` | `applicants` | `row_number`, `timestamp`, `name`, `phone`, `email`, `national_id`, `university`, `faculty`, `course`, `interview` (status), `round`, `final_status`, `raw_row` (JSON) |
| Round tabs (N of them) | `enrollments` | `round`, `applicant_key` (phone/national_id), `day_N` (JSON), `task_N` (JSON), `project`, `quiz`, `bonus`, `total`, `final_status`, `finalized` |
| `QuizDefinitions/Sections/Questions/Variants/CourseQuizzes` | `quiz_definitions`, `quiz_sections`, `quiz_questions`, `quiz_variants`, `course_quizzes` | as per existing `lib/quizBank.ts` types |
| `ExamAttempts` | `exam_attempts` | as per `lib/examAttempts.ts` types |
| `Certificates` | `certificates` | as per `lib/certificates.ts` types |
| `sync_metadata` | `sync_metadata` | `key` (PK), `value`, `last_synced_at`, `direction`, `status`, `error` |

**ID strategy:** Keep email as the immutable user identity key (matches current `SystemUsers` design). Applicants keep their sheet row position as `row_number` for traceability.

---

## 5. Sync design (bidirectional, conflict-safe)

### Direction A: DB → Sheets (push)
- Read all DB tables, write to corresponding Sheets tabs via `googleapis` (`values.update` / `append`).
- Respect `deleteDimension` 0-based gotcha and `'` text-marker convention (phones/IDs stay as text).
- Enqueue through `lib/sheetsWriteQueue.ts` (~50 writes/min) so large pushes don't blow quota.
- Emit `dashboard-update` SSE scope `sync` when done.

### Direction B: Sheets → DB (pull)
- Read all Sheets tabs (existing cached readers), upsert into DB tables.
- Use `email` / `row_number` / `round` as match keys; on conflict, **DB wins** (source of truth) but log the conflict to `sync_metadata` + activity log.

### Safety
- **Dry-run mode** before any write: report how many rows would change, never mutate.
- **One merged batch write per direction** (like finalize today) — single transaction where possible.
- **Rollback:** if sync fails mid-way, DB is untouched (Sheets writes are idempotent appends/updates keyed by ID).

---

## 6. Role matrix (enforced in every action)

| Operation | system_admin | admin | instructor | coordinator |
|-----------|-------------|-------|------------|-------------|
| Read data (all features) | ✅ | ✅ | ✅ (own scope) | ✅ (read-only) |
| Write data (all features) | ✅ | ✅ | ✅ (own scope) | ❌ |
| Manual sync button | ✅ | ✅ | ❌ | ❌ |
| View sync status/logs | ✅ | ✅ | ❌ | ❌ |
| 2:00 AM auto job | runs as system | runs as system | — | — |

This matches the existing server-action role matrix in AGENTS.md §5.

---

## 7. Migration path (existing Sheets → DB)

Since you said "look at 2" (reads from DB now), the one-time migration:

1. Deploy `lib/db/migrate.ts` (admin-only, one-time route or CLI script).
2. Read every Sheets tab via existing `googleSheets` readers.
3. Insert into DB tables (idempotent — re-runnable, skips existing IDs).
4. Verify counts match (DB row count == Sheets row count per tab).
5. Flip feature reads to DB; Sheets becomes mirror only.
6. Keep `.env.local` `MAIN_SPREADSHEET_ID` for sync; reads no longer need it.

No data is deleted from Sheets during migration.

---

## 8. Risks & mitigations

| Risk | Mitigation |
|------|------------|
| **Data divergence** between DB and Sheets | Single source of truth = DB. Sync is the only path to Sheets. Sync metadata logs every run. |
| **Sheets API quota** during big sync | Push through `sheetsWriteQueue` (~50 writes/min); chunk large tabs; dry-run first. |
| **Sync conflict** (someone edited sheet directly) | DB wins on conflict; conflict logged + surfaced on sync page. |
| **DB file corruption / loss** | `./data/iti.db` is gitignored — back it up with deployments; SQLite is a single file, easy to copy. |
| **Feature parity** (some edge case only worked via Sheets) | Migration reads *all* tabs, including computed columns (`Interview`, `Round`, `Final Status`). Pure logic modules (`classroomStatus.ts`, `grading.ts`, `interviewFilter.ts`) are unchanged — they operate on in-memory rows regardless of source. |
| **Auth breakage** | next-auth still issues JWT; only the credential lookup changes to DB. Test accounts (`@iti.local`) migrated as seed users. |

---

## 9. Rollback plan

If anything goes wrong after flip:

1. Revert the commit (`git revert`) — all feature code goes back to Sheets reads.
2. DB file (`./data/iti.db`) is left intact but unused; no data loss.
3. Sheets was never the write target during the flip, so Sheets data is still current.

---

## 10. Definition of done (verification gate)

Before this is considered complete:

- [ ] `npm test` green (all suites, including new `lib/db/*.test.ts`)
- [ ] `npx tsc --noEmit` clean
- [ ] `npm run lint` clean on touched files
- [ ] `NODE_OPTIONS='--max-old-space-size=4096' npx next build --webpack` green
- [ ] Sync page loads for `admin`/`system_admin`, rejected for `instructor`/`coordinator`
- [ ] Manual push/pull buttons work end-to-end (DB row ↔ Sheets row)
- [ ] 2:00 AM job scheduled (verify cron expression, not necessarily wait until 2 AM)
- [ ] Login, interviews, classroom, grades, quizzes, exams all read from DB (spot-check each feature)

---

## Next step

**Reply "approve plan"** and I'll create a git branch, implement `lib/db.ts` + schema first (TDD: tests before code), then migrate each feature layer one at a time, verifying tests/build after each. No changes to `main` until you sign off.
