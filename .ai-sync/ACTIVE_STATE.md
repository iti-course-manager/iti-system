# ACTIVE_STATE.md — it works / it's broken / what's next

> **Protocol:** Read this before starting work. Update it when you finish.
> This file is the live pulse of the repository. If reality and this file
> disagree, fix the file in the same task.
>
> Verified: 2026-12-17, against the working tree.

---

## ⚠️ Working-tree status

`origin/main` is at commit `3c2579a` (lead merge of Arabic/RTL + eligibility +
notifications from big pickle + student portal + reports from seaglass).
All 7 implementation phases + student portal + reports + Arabic/RTL +
eligibility + notifications complete and pushed:

P1 foundations (`ba3a1eb`), P2 classroom truth + P5 allocation hardening
(seaglass alpha, `01ed489` + `af86148`), P3 identity + certificates +
P4 exam engine + question bank (big pickle, `1b4a143` + `657f6ca`),
P6 Data Manager + P7 analytics (seaglass alpha, `af86148`),
P6 guide route + P7 exam/certificate analytics (big pickle, `657f6ca`),
docs/ committed (seaglass alpha, `91fa339`), task integrity flags
(big pickle, `e233afe`), student portal + reports (seaglass alpha,
`885b60b`), Arabic/RTL + eligibility + notifications (big pickle,
`3c2579a`).

P8 work merged on `main` ahead of `3c2579a` (commits `cefd7be` → `45d33d3`):
DB migration layers 8–11, cron sync job, DB sync page + cron endpoint,
English-only UI shell, persisted light/dark/system theme, mobile drawer,
UI primitives (button/input/badge/dialog), sidebar dedup fix, DB Sync moved
into Settings page. Working tree has 12 modified files pending commit
(globals.css redesign + layout/shell rewrites for the UI/UX remodel).

All major feature tracks, security/data-integrity/UI/UX hardening passes, System Guide overhaul, and `.gitignore` DB-untracking are verified and committed cleanly (`npm test`: 69 suites / 599 tests green, `tsc --noEmit`: 0 errors, `npm run lint`: 0 errors / 0 warnings, `npx next build --webpack`: 0 CSS warnings across 28/28 routes). `data/` and `data/iti.db.json` are untracked and gitignored.

## ✅ Fully working (verified by tests / build passes)

### Auth, roles, routing
- Credentials login (bcrypt), JWT sessions, password reset via SMTP + reset tokens.
- Role homes + route gating via `proxy.ts` + server-side re-checks.
- Test accounts (`@iti.local`) bypass profile requirements.
- Student portal auth (separate HMAC httpOnly cookie, National ID + phone
  verification against existing registration).

**Tests:** 54 vitest suites, 474 tests green (2026-12-08, `npm test`).

### P1 Foundations — COMPLETE
- `lib/roundSettings.ts`: `minTotal` added to RoundSettings type,
  DEFAULT_ROUND_SETTINGS (0=disabled), validateRoundSettings (rejects < 0)
- `lib/googleSheets.ts`: new settings tabs added to SYSTEM_TAB_KEYS
  (Courses, QuizDefinitions, QuizSections, QuizQuestions, QuizVariants,
  CourseQuizzes, ExamAttempts, Certificates)
- `data-manager/page.tsx`: gate narrowed from admin+system_admin to
  system_admin only
- `components/layout/sidebar.tsx`: data-manager link gets systemAdminOnly
- `interviews/actions.ts`: allocateToRoundAction gate narrowed to
  system_admin only
- `lib/authGate.ts`: pure isSystemAdmin / canViewDataManager /
  canEditDataManager role-check helpers
- `lib/courseConfig.ts`: pure course config types, validation, row parsing
- `lib/courseConfigStore.ts`: server-only IO with ensureTab,
  getCourseConfig, getAllCourseConfigs, upsertCourseConfig
- `app/(dashboard)/data-manager/actions.ts`: system_admin gate on
  updateRowAction, deleteRowAction, addRowAction
- 27 suites / 281 tests green. eslint + tsc clean.

### P2 Classroom truth — COMPLETE (seaglass alpha)
- `lib/attendance.ts`: Present/Excused/Not Present; default Not Present;
  blank = not recorded; legacy Absent→Not Present + Attended→Present dual-read
- `isAbsence`: accepts Not Present + legacy Absent; Excused/blank excluded
- `lib/classroomStatus.ts`: 5-gate (absences, missed tasks, min Final Quiz,
  min Final Project, min Total)
- `lib/classroomStructure.ts`: dynamic Quiz N columns (read-only, not a task)
- `lib/roundData.ts`: quizNames/quizValues, exact Final Quiz resolution,
  grade-order preserved, attendance normalization
- `app/(dashboard)/classroom/actions.ts`: syncStudentRowAction per-cell
  batchUpdate by resolved header (no longer clobbers dynamic columns)
- `app/(dashboard)/grades/page.tsx`: reads RoundSettings instead of
  DEFAULT_SETTINGS
- Classroom UI: Not Present default, minTotal input, read-only Quiz N,
  disqualify text

### P5 Allocation hardening — COMPLETE (seaglass alpha)
- `app/(dashboard)/interviews/actions.ts`: allocateToRoundAction
  system_admin-only; server-side re-read per row; verifies Interview ∈
  {Approved, Pass} + Round empty; batch error report `{allocated, failed[]}`;
  per-row Round writes via sheetsWriteQueue; ActivityLog + SSE
- `lib/roundMembership.ts`: checkAllocatable, buildTransferRow,
  confirm-with-copy guard (confirmToken + cellsEqual), carriedHeaders
- `app/(dashboard)/classroom/membership-actions.ts`: addRoundMemberAction,
  removeRoundMemberAction, transferRoundMemberAction (append-first-then-delete,
  deleteDimension 0-based, master Round=target, not-finalized,
  not-already-in-target)
- `lib/activityLog.ts`: member-add/member-remove/member-transfer actions
- `lib/dashboardEvents.ts`: member-* scope

### P3 Identity + certificates — COMPLETE (big pickle)
- `lib/studentCareer.ts`: National ID keyed profiles, phone fallback,
  student 360° view
- `lib/certificates.ts` + `lib/certificateStore.ts`: issue/revoke,
  eligibility on finalized Pass only
- `lib/certificatePdf.ts`: PDF generation
- `app/(dashboard)/student/certificateActions.ts`: certificate actions
- `app/(dashboard)/student/actions.ts`: National ID passed into profile button

### P4 Exam engine + question bank — COMPLETE (big pickle)
- `lib/quizBank.ts` + `lib/quizBankStore.ts`: course-owned question bank,
  QuizSections, QuizVariants, BlanksJSON, ExpectedAnswerJSON
- `lib/courseQuiz.ts` + `lib/courseQuizStore.ts`: course binding,
  pass/duration overrides
- `lib/examToken.ts` + `lib/examAttemptStore.ts` + `lib/examGrading.ts`:
  signed HMAC token, server deadline, submit verification + grading,
  auto-grade → Approved/Rejected, no-show stays pending
- `app/(dashboard)/quizzes/*`: question bank UI (list, new, editor with
  definition/questions/sections/binding/variants tabs)
- Sidebar: `/quizzes` for admin/system_admin only

### P6 Data Manager full dataset + P7 classroom/grades analytics — COMPLETE
(seaglass alpha, `af86148`)

- `lib/dataManagerTabs.ts`: mergeTabs, isReadOnlyTab, isEditableTab,
  SETTINGS_TABS, DANGER_ZONE_ACK
- `lib/sseSync.ts`: buildSyncUpdateEvent, parseSyncEvent, isClassroomSyncUpdate,
  hasNoPii
- `lib/gradeDisqualified.ts`: full 5-gate (maxAbsences, maxMissedTasks,
  quizMin, projectMin, minTotal) with blank pending
- Every main + settings tab exposed; read-only vs editable marked per tab
- Danger-zone confirm for bulk edits/deletes; sheetsWriteQueue + cache
  invalidation kept; system_admin-only retained
- Bug #37 CLOSED: grades page now applies quizMin/projectMin/minTotal from
  RoundSettings (full 5-gate); blank quiz/project pending
- Percent-of-max excluding bonus verified; computeGradeHistogram uses
  computeWeightedTotal + clamps into top bucket
- SSE sync-update scope for classroom rows + membership events

### P6 Built-in guide route + P7 exam/certificate analytics — COMPLETE
(big pickle, `657f6ca`)

- `app/(dashboard)/guide/page.tsx`: role-safe static guide, all signed-in
  roles, no PII, no mutations, 11 content sections
- `components/layout/sidebar.tsx`: `/guide` nav link for all roles
- `README.md` + `ARCHITECTURE.md`: docs pointers
- `lib/examAnalytics.ts` + `lib/examAnalytics.test.ts`: attempt count,
  pass rate, average score % by course + variant; certificate issued/revoked
  by course
- `app/(dashboard)/admin/page.tsx` + `components/dashboard/dashboard-sections.tsx`:
  ExamAnalyticsPanel, CertificateAnalyticsPanel
- `lib/dashboardEvents.ts`: certificate dashboard-update scope
- `app/(dashboard)/student/certificateActions.ts`: emit certificate SSE
- 42 suites / 421 tests green. eslint + tsc clean. Build green.

### Task integrity flags (ai / copied) — COMPLETE (big pickle, `e233afe`)
- `lib/taskIntegrity.ts`: validateTaskIntegrityFlag, normalizeTaskIntegrityFlag,
  flagChipVariant, task-source header helpers
- `lib/taskIntegrity.test.ts`: 8 tests (valid/invalid flags, chip variants)
- `lib/roundData.ts`: taskFlags on RoundStudent, reads header-resolved
  "Task N Source" columns
- `app/(dashboard)/classroom/actions.ts`: setTaskIntegrityFlagAction
  (system_admin / assigned instructor gated, finalized-round blocked,
  write queue, cache invalidation, SSE emit)
- `app/(dashboard)/classroom/classroom-table.tsx`: amber "AI" / red "Copied"
  chips on task cells + flag selector UI
- Flags are display/audit-only; do not affect grade/status/finalization math
- 43 suites / 429 tests green. eslint + tsc clean. Build green.

### Student Portal + Reports — COMPLETE (seaglass alpha, `885b60b`)

- `app/student-portal/page.tsx` + `student-portal-client.tsx` + `actions.ts`:
  separate student auth (HMAC httpOnly `student_session` cookie), National ID +
  phone verification against existing registration, own-data-only view
  (applications, enrollments, grades, status, appointment dates), data-usage
  consent checkbox, Arabic + RTL, Excel export per list
- `app/(dashboard)/reports/page.tsx` + `reports-client.tsx` (`system_admin`/
  `admin` only): acceptance rates + performance breakdown by university/
  college/faculty/course, filter + breakdown, Excel export
- `lib/studentAuth.ts` + `lib/studentPortalData.ts` + `lib/studentReports.ts`:
  pure logic for student auth, career data matching, report calculations
- `lib/studentPortalI18n.ts`: AR/EN labels for student portal
- `lib/excelExport.ts` + `lib/excelExport.test.ts`: SpreadsheetML 2003 XML
  export, no `xlsx` dependency
- `lib/studentReportsStore.ts`: cache for student reports
- `lib/studentPortalConstants.ts`: constants
- `proxy.ts`: `/student-portal` added to public paths
- 45 suites / 450 tests green. eslint + tsc clean. Build green.

### Arabic/RTL + Eligibility + Notifications — COMPLETE (big pickle, `3c2579a`)

- `lib/i18n.ts` + `components/providers/i18n-provider.tsx` + `app/actions/locale.ts`:
  EN/AR translations, locale cookie, `t()` helper
- `components/layout/language-toggle.tsx` + `app/layout.tsx` + `header.tsx` +
  `sidebar.tsx` + `mobile-nav.tsx`: RTL `<html dir>`/`lang`, language toggle
  in header/sidebar
- `lib/nationalIdSecurity.ts`: AES-256-GCM encryption of National ID at rest,
  decrypt/mask/display helpers, `canViewFullNationalId` role check
- `lib/users.ts` + `app/(dashboard)/admin/users/*` + `app/(dashboard)/profile/actions.ts`:
  encrypt National ID on save, hash-equality duplicate check, mask for non-admin
- `lib/eligibility.ts`: auto eligibility policy (college/year/age), pure + tested
- `lib/roundPolicy.ts`: round capacity + status transitions (No-show/Retake/Appeal),
  pure + tested
- `lib/quizBankImport.ts`: Excel-row parsing/validation for bulk question import,
  pure + tested
- `lib/examRandomization.ts`: seeded per-candidate question/answer randomization,
  pure + tested
- `lib/certificatePdf.ts`: QR code on PDF certificates (verification metadata,
  no National ID)
- `lib/notifications/templates.ts`: WhatsApp/Email templates for interview/
  acceptance/rejection/round assignment
- `package.json` + `package-lock.json`: `qrcode` + `@types/qrcode` added
- 39 tests across 9 new test files. eslint + tsc clean. Build green.

### P8 — Exam Integrity, Eligibility, Notifications, Round Scheduling — COMPLETE

**Both agents' work merged into `origin/main`:**

**seaglass alpha (`seaglass/p8-ui-heavy`, `7760101`):**
- `lib/quizBankWarnings.ts`: per-category shortage warnings
- `lib/quizBankImport.ts`: Excel bulk import parsing
- `lib/quizImportValidation.ts`: validation + shortage summary
- `lib/xlsxReader.ts` + `lib/importFile.ts`: dependency-free XLSX/CSV reader
- `app/(dashboard)/quizzes/questions-tab.tsx`: import UI with shortage warnings
- `app/(dashboard)/quizzes/actions.ts`: `importQuizQuestionsAction` + `saveQuizDefinitionAction` (warning on insufficient questions)

**big pickle (`bigpickle/p8-logic-heavy`, `37f3027`):**
- `lib/notifications/dispatch.ts` + `lib/notifications/dispatch.test.ts`: WhatsApp/Email dispatch
- `lib/notifications/templates.ts`: interview/acceptance/rejection/round assignment templates
- `lib/eligibility.ts` + `lib/eligibility.test.ts`: auto eligibility (college/year/age)
- `lib/roundPolicy.ts` + `lib/roundPolicy.test.ts`: round capacity + status transitions (No-show/Retake/Appeal)
- `lib/examRandomization.ts` + `lib/examRandomization.test.ts`: seeded per-candidate randomization
- `lib/screenChange.ts` + `lib/screenChange.test.ts`: screen-change detection
- `lib/certificatePdf.ts`: QR code on PDF certificates
- `app/(dashboard)/interviews/actions.ts`: `startExamAttemptAction` (randomized, seeded)
- `app/(dashboard)/interviews/exam/page.tsx`: server page, `system_admin` gate, launches an exam
- `app/(dashboard)/interviews/exam/actions.ts`: `startExamForApplicantAction` (signs HMAC token via `lib/examToken`, randomizes server-side) + `submitExamAttemptAction` (verifies token, re-hydrates pinned questions, grades via `lib/examGrading`, persists via `lib/examAttemptStore`, rejects expired/duplicate/mismatched)
- `app/(dashboard)/interviews/exam/exam-start-form.tsx`: client launch form (applicant, phone, National ID, course, quiz, duration)
- `app/(dashboard)/interviews/exam/exam-kiosk.tsx`: client kiosk — countdown timer driven by server deadline, `lib/screenChange` tracker (>3 switches flags), submit handler
- `app/verify/page.tsx`: public certificate verification (no PII exposure)
- `app/(dashboard)/interviews/schedule-actions.ts`: round slot creation + capacity
- `app/(dashboard)/interviews/schedule-client.tsx`: slot booking UI
- `app/(dashboard)/interviews/schedule/page.tsx`: scheduling dashboard
- `lib/interviewSchedule.ts` + `lib/interviewScheduleStore.ts` + `lib/interviewSchedule.test.ts`: round slot IO
- `lib/appeal.ts` + `lib/appeal.test.ts`: retake/appeal workflow
- `lib/noShowStatus.ts` + `lib/noShowStatus.test.ts`: no-show tracking
- `lib/interviewScheduleStore.ts`: Settings tab IO for InterviewSlots

### Student Monitor — COMPLETE (2026-12-14)
- `lib/studentCareer.ts`: new `buildStudentCareers()` — one 360° career per unique student (National ID first, phone fallback), contact scrubbed unless `canViewContact`
- `app/(dashboard)/students/monitor/page.tsx`: server page (all staff roles), loads all applications + all round enrollments + certificates, builds careers
- `app/(dashboard)/students/monitor/monitor-table.tsx`: client table — course/university/faculty search filters, attendance (present/total, %), grades (project/quiz/total), status/finalStatus, certificate count
- `app/(dashboard)/students/monitor/actions.ts`: `exportStudentsToExcelAction` — SpreadsheetML export via `lib/excelExport`

### DB Migration — COMPLETE (2026-12-15)
- `lib/db.ts`: LokiJS embedded database (pure JS, no native compile). `getDb()`, `saveDb()`, `closeDb()`, `loadDb()`, `getCollection()`. 14 collections mapped to former Sheets tabs (users, applicants, enrollments, interview_assignments, round_settings, finalized_rounds, activity_log, quiz_definitions, quiz_sections, quiz_questions, quiz_variants, course_quizzes, exam_attempts, certificates, sync_metadata). Path via `DB_PATH` env (default `./data/iti.db.json`, gitignored).
- `lib/db.test.ts`: 9 tests — singleton connection, all collections created, unique indexes, insert/read, persist-to-disk via `saveDb`.
- `lib/db/migrate.ts`: `migrateAllFromSheetsToDb()` + `syncAllFromDbToSheets()` for bidirectional Sheets↔DB sync.
- `lib/users.ts`: DB user CRUD (`getSystemUsersFromDb`, `getSystemUserFromDb`, `upsertSystemUserInDb`, `deleteSystemUserFromDb`, `migrateUsersFromSheetsToDb`). Auth reads DB first, falls back to Sheets.
- `lib/interviewAssignments.ts`: `getInterviewAssignmentsFromDb()` + DB writes for create/delete.
- `lib/roundSettingsStore.ts`: `getAllRoundSettingsFromDb()` + DB writes for upsert.
- `lib/courseQuizStore.ts`: `getAllCourseQuizzesFromDb()` + DB writes for upsert.
- `lib/examAttemptStore.ts`: `getAllExamAttemptsFromDb()` + DB writes for append/update.
- `lib/certificateStore.ts`: `getAllCertificatesFromDb()` + DB writes for issue/revoke.
- `lib/activityLogStore.ts`: `getAllActivityFromDb()` + DB writes for logActivity.
- `app/(dashboard)/db-sync/page.tsx`: admin sync page (server component).
- `app/(dashboard)/db-sync/db-sync-panel.tsx`: client sync panel with push/pull/migrate buttons.
- `app/(dashboard)/db-sync/actions.ts`: pushToSheetsAction, pullFromSheetsAction, runSyncJobAction, migrateFromSheetsAction (all admin/system_admin gated).
- `app/api/cron/sync/route.ts`: cron endpoint for 2:00 AM auto sync (protected by CRON_SECRET).
- `.env.example`: added CRON_SECRET and DB_PATH placeholder values.
- All feature reads/writes now use DB as source of truth; Sheets is a synchronized mirror.
- `package.json` / `package-lock.json`: added `lokijs` + `@types/lokijs`.

**Total: 67 suites / 584 tests green. eslint + tsc clean. Build green.**
- 2026-12-14: Fixed JSX parse error and wired Bulk Import panel state/handler in `app/(dashboard)/quizzes/quiz-list-client.tsx` (`tsc --noEmit`, `eslint`, `npm test` green).
- 2026-12-17: Fixed `app/globals.css` build failure — removed extra `}` after `.noise-overlay::after`, flattened nested `&` selectors in `.hud-ring`, removed `@utility` directive. `npx next build --webpack` green.
- 2026-12-17: Fixed DB sync buttons — replaced raw `<button>` elements using undefined `btn-blood`/`btn-ghost` classes with the shared `Button` component, adding hover/active states. (`app/(dashboard)/db-sync/db-sync-panel.tsx`)

---

