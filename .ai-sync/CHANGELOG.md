# CHANGELOG.md — recent major changes

> Protocol: every agent appends its task's changes here (newest first) with a
> one-line file list. Keep it factual; link the section of
> `.ai-sync/ARCHITECTURE.md` if the change alters architecture.

## Fix DB Sync Button Styling (2026-12-17)
- `app/(dashboard)/db-sync/db-sync-panel.tsx`: replaced raw `<button>`
  elements using undefined `btn-blood`/`btn-ghost` classes with the shared
  `Button` component (primary/ghost variants). Buttons now have proper
  padding, border-radius, accent hover states, active scale feedback, and
  disabled styling — clear hover/active affordance.

## UI/UX Remodel + Build Fix (2026-12-17)
- `app/globals.css`: redesigned design-system CSS — removed invalid `@utility` directive, flattened nested `&` selectors, removed extra `}` brace. `npx next build --webpack` green.
- `components/layout/sidebar.tsx`: English-only labels, mobile drawer toggle with router, collapsed/expanded widths, theme-aware styling.
- `components/layout/header.tsx`: English-only labels, theme-aware panel background, account dropdown styling.
- `components/layout/mobile-nav.tsx`: English-only labels, mobile drawer navigation.
- `components/layout/dashboard-shell.tsx`: English-only layout shell.
- `components/ui/button.tsx`: UI primitive button component.
- `app/(dashboard)/admin/page.tsx`, `app/(dashboard)/classroom/page.tsx`, `app/(dashboard)/grades/page.tsx`, `app/(dashboard)/interviews/page.tsx`, `app/(dashboard)/quizzes/page.tsx`, `app/(dashboard)/students/monitor/page.tsx`: rewritten for English-only, light/dark theme, mobile-responsive design.

## DB Migration — Complete (2026-12-15)
- `lib/db.ts`: LokiJS embedded database (pure JS, no native compilation). 14 collections mapped to former Sheets tabs.
- `lib/db.test.ts`: 9 tests — singleton, all collections, unique indexes, insert/read, disk persistence.
- `lib/db/migrate.ts`: `migrateAllFromSheetsToDb()` + `syncAllFromDbToSheets()` for bidirectional Sheets↔DB sync.
- `lib/users.ts`, `lib/interviewAssignments.ts`, `lib/roundSettingsStore.ts`, `lib/courseQuizStore.ts`, `lib/examAttemptStore.ts`, `lib/certificateStore.ts`, `lib/activityLogStore.ts`: all migrated to read from DB first, fall back to Sheets, write to both during migration window.
- `app/(dashboard)/db-sync/`: admin sync page + client panel + server actions for push/pull/migrate.
- `app/api/cron/sync/route.ts`: cron endpoint for 2:00 AM auto sync (CRON_SECRET protected).
- `.env.example`: added CRON_SECRET and DB_PATH.
- `package.json` / `package-lock.json`: added `lokijs` + `@types/lokijs`.
- All feature reads/writes now use DB as source of truth; Sheets is a synchronized mirror.

## DB Migration — Layer 1: embedded database (2026-12-15)
- `lib/db.ts`: LokiJS embedded database (pure JS, no native compilation). `getDb()`, `saveDb()`, `closeDb()`, `loadDb()`, `getCollection()`. 14 collections mapped to former Sheets tabs. Path via `DB_PATH` env (default `./data/iti.db.json`, gitignored).
- `lib/db.test.ts`: 9 tests — singleton, all collections, unique indexes, insert/read, disk persistence.
- `package.json` / `package-lock.json`: added `lokijs` + `@types/lokijs`.
- Feature reads/writes still hit Google Sheets; DB is the foundation, not yet wired to features.

## P8 — Exam Kiosk UI + Student Monitor (2026-12-14)

**Exam kiosk (`app/(dashboard)/interviews/exam/`):**
- `app/(dashboard)/interviews/exam/page.tsx`: server page, `system_admin` gate, launches an exam via `startExamAttemptAction`.
- `app/(dashboard)/interviews/exam/actions.ts`: `startExamForApplicantAction` (signs an HMAC exam token via `lib/examToken`, randomizes questions server-side) + `submitExamAttemptAction` (verifies token, re-hydrates pinned questions, grades via `lib/examGrading`, persists score/status/answers/screenChanges via `lib/examAttemptStore`, rejects expired/duplicate/mismatched attempts).
- `app/(dashboard)/interviews/exam/exam-start-form.tsx`: client launch form (applicant, phone, National ID, course, quiz, duration).
- `app/(dashboard)/interviews/exam/exam-kiosk.tsx`: client kiosk with countdown timer driven by server deadline, `lib/screenChange` tracker (visibilitychange/blur/focus/pageshow, >3 switches flags), submit handler.

**Student monitor (`app/(dashboard)/students/monitor/`):**
- `lib/studentCareer.ts`: new `buildStudentCareers()` — one 360° career per unique student (National ID first, phone fallback), contact scrubbed unless `canViewContact`.
- `app/(dashboard)/students/monitor/page.tsx`: server page (all staff roles), loads all applications + all round enrollments + certificates, builds careers.
- `app/(dashboard)/students/monitor/monitor-table.tsx`: client table with course/university/faculty search filters, attendance (present/total, %), grades (project/quiz/total), status/finalStatus, certificate count.
- `app/(dashboard)/students/monitor/actions.ts`: `exportStudentsToExcelAction` — SpreadsheetML export via `lib/excelExport`.

**Total: 65 suites / 570 tests green. eslint + tsc clean. Build green.** (`/interviews/exam` and `/students/monitor` routes verified in `npx next build --webpack`.)

## Fix Quiz List Bulk Import JSX & Wiring (2026-12-14)
- `app/(dashboard)/quizzes/quiz-list-client.tsx`: restored missing `{quizzes.length === 0 ? (` ternary opener (fixing build parse error), removed duplicate `accept` prop, and wired `handleImport` + state (`importQuizId`, `importCourseId`, `selectedFile`, `importing`, `importError`, `importResult`) to `importQuizQuestionsAction` with proper `QuizSummary` fields and `rowIssues` rendering.

## P8 — Exam Integrity, Eligibility, Notifications, Round Scheduling (2026-12-13) — committed as `ecc46b7` (lead merge) on `main`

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
- `app/(dashboard)/interviews/exam/*`: kiosk UI with screen-change detection
- `app/verify/page.tsx`: public certificate verification (no PII exposure)
- `app/(dashboard)/interviews/schedule-actions.ts`: round slot creation + capacity
- `app/(dashboard)/interviews/schedule-client.tsx`: slot booking UI
- `app/(dashboard)/interviews/schedule/page.tsx`: scheduling dashboard
- `lib/interviewSchedule.ts` + `lib/interviewScheduleStore.ts` + `lib/interviewSchedule.test.ts`: round slot IO
- `lib/appeal.ts` + `lib/appeal.test.ts`: retake/appeal workflow
- `lib/noShowStatus.ts` + `lib/noShowStatus.test.ts`: no-show tracking
- `lib/interviewScheduleStore.ts`: Settings tab IO for InterviewSlots

**Total: 65 suites / 570 tests green. eslint + tsc clean. Build green.**

## Student Portal + Reports (2026-12-08) — committed as `885b60b` (seaglass alpha) on `main`

- **`app/student-portal/page.tsx` + `student-portal-client.tsx` + `actions.ts`**:
  separate student auth (HMAC httpOnly `student_session` cookie), National ID +
  phone verification against existing registration, own-data-only view
  (applications, enrollments, grades, status, appointment dates), data-usage
  consent checkbox, Arabic + RTL, Excel export per list
- **`app/(dashboard)/reports/page.tsx` + `reports-client.tsx`** (`system_admin`/
  `admin` only): acceptance rates + performance breakdown by university/
  college/faculty/course, filter + breakdown, Excel export
- **`lib/studentAuth.ts` + `lib/studentPortalData.ts` + `lib/studentReports.ts`**:
  pure logic for student auth, career data matching, report calculations
- **`lib/studentPortalI18n.ts`**: AR/EN labels for student portal
- **`lib/excelExport.ts` + `lib/excelExport.test.ts`**: SpreadsheetML 2003 XML
  export, no `xlsx` dependency
- **`lib/studentReportsStore.ts`**: cache for student reports
- **`lib/studentPortalConstants.ts`**: constants
- **`proxy.ts`**: `/student-portal` added to public paths
- npm test: 54 suites / 474 tests green. eslint + tsc clean. Build green.

## Arabic/RTL + Eligibility + Notifications (2026-12-08) — committed as `3c2579a` (big pickle) on `main`

- **`lib/i18n.ts` + `components/providers/i18n-provider.tsx` + `app/actions/locale.ts`**:
  EN/AR translations, locale cookie, `t()` helper
- **`components/layout/language-toggle.tsx` + `app/layout.tsx` + `header.tsx` +
  `sidebar.tsx` + `mobile-nav.tsx`**: RTL `<html dir>`/`lang`, language toggle
  in header/sidebar
- **`lib/nationalIdSecurity.ts`**: AES-256-GCM encryption of National ID at rest,
  decrypt/mask/display helpers, `canViewFullNationalId` role check
- **`lib/users.ts` + `app/(dashboard)/admin/users/*` +
  `app/(dashboard)/profile/actions.ts`**: encrypt National ID on save,
  hash-equality duplicate check, mask for non-admin
- **`lib/eligibility.ts`**: auto eligibility policy (college/year/age), pure +
  tested
- **`lib/roundPolicy.ts`**: round capacity + status transitions (No-show/Retake/
  Appeal), pure + tested
- **`lib/quizBankImport.ts`**: Excel-row parsing/validation for bulk question
  import, pure + tested
- **`lib/examRandomization.ts`**: seeded per-candidate question/answer
  randomization, pure + tested
- **`lib/certificatePdf.ts`**: QR code on PDF certificates (verification
  metadata, no National ID)
- **`lib/notifications/templates.ts`**: WhatsApp/Email templates for interview/
  acceptance/rejection/round assignment
- **`package.json` + `package-lock.json`**: `qrcode` + `@types/qrcode` added
- npm test: 54 suites / 474 tests green. eslint + tsc clean. Build green.

## Task integrity flags (ai / copied) — committed as `e233afe` (big pickle) on `main`

- **`lib/taskIntegrity.ts`** — validateTaskIntegrityFlag, normalizeTaskIntegrityFlag,
  flagChipVariant, task-source header helpers
- **`lib/taskIntegrity.test.ts`** — 8 tests (valid/invalid flags, chip variants)
- **`lib/roundData.ts`** — taskFlags on RoundStudent, reads header-resolved
  "Task N Source" columns
- **`app/(dashboard)/classroom/actions.ts`** — setTaskIntegrityFlagAction
  (system_admin / assigned instructor gated, finalized-round blocked,
  write queue, cache invalidation, SSE emit)
- **`app/(dashboard)/classroom/classroom-table.tsx`** — amber "AI" / red "Copied"
  chips on task cells + flag selector UI
- Flags are display/audit-only; do not affect grade/status/finalization math
- npm test: 43 suites / 429 tests green. eslint + tsc clean. Build green.

## docs/ spec-implementation-plan.md + data-sources.md — committed as `91fa339` (seaglass alpha) on `main`

- **`docs/spec-implementation-plan.md`** — full implementation plan for all 8
  functional areas, phased order (P0–P7), role matrix, test matrix, open
  decisions, Appendix A tab header contracts, migration map M0–M7
- **`docs/data-sources.md`** — live/fake data-source mapping, IDs redacted,
  no fake mirror

## P6 Built-in guide route + P7 exam/certificate analytics — committed as `657f6ca` (big pickle) on `main`

- **`lib/dataManagerTabs.ts`** — mergeTabs, isReadOnlyTab, isEditableTab,
  SETTINGS_TABS, DANGER_ZONE_ACK (+3 tests)
- **`lib/sseSync.ts`** — buildSyncUpdateEvent, parseSyncEvent,
  isClassroomSyncUpdate, hasNoPii (+6 tests)
- **`lib/gradeDisqualified.ts`** — full 5-gate (maxAbsences, maxMissedTasks,
  quizMin, projectMin, minTotal) with blank pending (+38 tests)
- Every main + settings tab exposed; read-only vs editable marked per tab
- Danger-zone confirm for bulk edits/deletes; sheetsWriteQueue + cache
  invalidation kept; system_admin-only retained
- Bug #37 CLOSED: grades page now applies quizMin/projectMin/minTotal from
  RoundSettings (full 5-gate); blank quiz/project pending
- Percent-of-max excluding bonus verified; computeGradeHistogram uses
  computeWeightedTotal + clamps into top bucket
- SSE sync-update scope for classroom rows + membership events
- npm test: 41 suites / 418 tests green. eslint + tsc clean. Build green.

## P5 Allocation hardening + P2 Classroom truth (2026-12-06) — committed as `01ed489` (seaglass alpha) on `main`

- **`lib/attendance.ts`** — Present/Excused/Not Present; default Not Present;
  blank = not recorded; legacy Absent→Not Present + Attended→Present dual-read
- **`lib/classroomStatus.ts`** — 5-gate: absences, missed tasks, min Final Quiz,
  min Final Project, min Total
- **`lib/classroomStructure.ts`** — dynamic Quiz N columns (read-only, not a task)
- **`lib/roundData.ts`** — quizNames/quizValues, exact Final Quiz resolution,
  grade-order preserved, attendance normalization
- **`app/(dashboard)/classroom/actions.ts`** — syncStudentRowAction per-cell
  batchUpdate by resolved header (no longer clobbers dynamic columns)
- **`app/(dashboard)/grades/page.tsx`** — reads RoundSettings instead of
  DEFAULT_SETTINGS
- **`lib/roundMembership.ts`** — checkAllocatable, buildTransferRow,
  confirm-with-copy guard, carriedHeaders
- **`app/(dashboard)/classroom/membership-actions.ts`** — add/remove/transfer
  with confirm-with-copy, append-first-then-delete, deleteDimension 0-based
- **`lib/activityLog.ts`** — member-add/member-remove/member-transfer actions
- **`lib/dashboardEvents.ts`** — member-* scope
- **`app/(dashboard)/interviews/actions.ts`** — allocateToRoundAction system_admin
  only; server re-read per row; Interview ∈ {Approved, Pass} + Round empty;
  batch error report; sheetsWriteQueue; ActivityLog + SSE
- npm test: 31 suites / 310 tests green. eslint + tsc clean. Build green.

## P4 Exam engine + P3 Identity/certificates (2026-12-06) — committed as `1b4a143` (big pickle) on `main`

- **`lib/quizBank.ts` + `lib/quizBankStore.ts`** — course-owned question bank,
  QuizSections, QuizVariants, BlanksJSON, ExpectedAnswerJSON
- **`lib/courseQuiz.ts` + `lib/courseQuizStore.ts`** — course binding,
  pass/duration overrides
- **`lib/examToken.ts` + `lib/examAttemptStore.ts` + `lib/examGrading.ts`** —
  signed HMAC token, server deadline, submit verification + grading,
  auto-grade → Approved/Rejected, no-show stays pending
- **`lib/studentCareer.ts`** — National ID keyed profiles, phone fallback
- **`lib/certificates.ts` + `lib/certificateStore.ts`** — issue/revoke,
  eligibility on finalized Pass only
- **`lib/certificatePdf.ts`** — PDF generation
- **`app/(dashboard)/quizzes/*`** — question bank UI (list, new, editor)
- **`app/(dashboard)/student/certificateActions.ts`** — certificate actions
- **`components/layout/sidebar.tsx`** — `/quizzes` for admin/system_admin only
- npm test: 38 suites / 402 tests green. eslint + tsc clean. Build green.

## P1 Foundations complete (2026-12-03) — committed as `ba3a1eb` on `main`

- **`lib/authGate.ts` + `lib/authGate.test.ts`** — pure `isSystemAdmin` /
  `canViewDataManager` / `canEditDataManager` role-check helpers
- **`lib/courseConfig.ts` + `lib/courseConfig.test.ts`** — pure course config
  types, validation, and row parsing for the `Courses` settings tab
- **`lib/courseConfigStore.ts`** — server-only IO with `ensureTab`,
  `getCourseConfig`, `getAllCourseConfigs`, `upsertCourseConfig` (cache
  invalidation wired)
- **`app/(dashboard)/data-manager/actions.ts`** — `system_admin` gate on
  `updateRowAction`, `deleteRowAction`, `addRowAction` via shared
  `requireSystemAdmin`
- Plus all changes from `226e16c`: `minTotal` in `roundSettings.ts`, new tabs
  in `SYSTEM_TAB_KEYS`, `data-manager/page.tsx` + `sidebar.tsx` role gates,
  `allocateToRoundAction` gate, `cacheInvalidation.test.ts`
- npm test: 27 suites / 281 tests green. eslint + tsc clean.

## Plan review vs live sheets + doc drift fixes (2026-12-02) — docs only

- **`docs/spec-implementation-plan.md`** — precision edits after read-only live
  verification: `minTotal` is a `SettingsJSON` key (no column); Appendix A
  rewritten as a coherent copy-paste contract (annotated columns, `ExamAttempts`
  without `Round`, `Status`/`Mode` enums, `Certificates` snapshot fields,
  optional `VerificationCode`); `minTotal` gates the **weighted** total used at
  finalize and the finalize preview must report status flips when weights
  change; `isAbsence` keeps blank = "not recorded" (only `Not Present`/`Absent`
  count).
- **`AGENTS.md` / `.ai-sync/ARCHITECTURE.md`** — drift correction: there is no
  `Settings` tab; documented `RoundSettings` (`Round, UpdatedAt, UpdatedBy,
  SettingsJSON`), `ActivityLog`, `SystemUsers` A:M (Theme/Animations/Accent) and
  the blank-but-positional D/E/F headers; removed the duplicated
  `Form_Responses_1`/`InterviewAssignments` rows; test count → 25 suites.
- **`.ai-sync/ACTIVE_STATE.md`** — records the eight verification results,
  including the operational gap that every instructor/coordinator currently has
  empty `AssignedRounds` (their classroom lists resolve empty).
- `npm test` green: 25 suites / 256 tests. **No production code touched.**

## Voice-note cross-check (2026-12-02) — all 9 original recordings transcribed

- Transcribed all 8 WhatsApp voice notes from 2026-11-26 **plus the follow-up
  recording of 2026-12-02** (Groq Whisper `whisper-large-v3`, via the project's
  own `GROQ_API_KEY`; audio never stored in the repo — transcripts kept in
  `%TEMP%`).
- **Coverage confirmed:** per-course categories + per-question points + total
  marks + pass mark + random draw; timer configured in the quiz step; Name /
  Phone / National ID kiosk gate; auto-grade on finish; National ID (not phone,
  not name) as the profile key; system_admin date-range / multi-faculty /
  multi-university allocation with custom round name; allocated rows leave
  Interviews for Classroom; new classroom = Final Project + Final Quiz; add/
  remove Day/Task; checkmark-or-score tasks; per-round pass rules → red row;
  Excel-like Data Manager for system_admin only; a "How to use" page holding
  everything explained; interview has both manual-grade and exam modes.
- **Plan amended:** form independence/resilience (Area 1), no-show stays
  pending + instructor/coordinator kiosk (Area 3), failing rule visible on the
  row (Area 7), and §12 gained items 11–14 (scratch spreadsheet, Bonus at
  creation, course-owned vs quiz-owned bank, 2 vs 3 attendance states).
- **Follow-up recording (2026-12-02 14:41) added:** uncovered an undesigned
  feature — **round membership add/remove/transfer** (spec requires it; only
  `kickStudentFromRoundAction` exists today, keyed by phone). New Area 6 block
  designs it (transfer must carry every grade cell — voice warns today's move
  "cancels the grades"), P5 scope + role matrix + test matrix + acceptance
  scenario 11 updated, and §12 item 11 now records the mechanism (clone the
  Google Form onto a separate Gmail feeding the scratch sheet). New §12.15 asks
  which transfer guard is wanted.
- **Voice-note decisions locked (2026-12-03):** scratch spreadsheet REJECTED
  (main+settings only); Bonus present at creation; question bank is **course-
  owned** (`QuizQuestions` gains `CourseId`, `CourseQuizzes` assembles via
  `QuestionSelectionJSON`); attendance is **three states** (Present/Excused/
  Not Present); coordinator triage = exam console + assigned scope only; inter-
  view vocabulary migration = dual-read + batch rewrite after P5; no-interview
  courses = auto-`Approved` + audit note; certificates = profile + internal PDF
  first; question types = MCQ + true/false first; E2E tooling = vitest + manual
  QA; transfer guard = confirm-with-copy **(c) with (b) underneath**. Data-model
  table + Appendix A updated.
- **Quiz-file additions (2026-12-03):** user supplied course-ending quiz files
  (Python quizzes 1–4, SQL exam, model answers + answer keys). Could not read
  binary PDF/DOCX content, so design captured from description. Interview quizzes
  reuse the same structure as course-ending quizzes. Expanded quiz-bank schema:
  `QuizSections` (MCQ/code/output-trace/essay/practical with weight),
  `QuizQuestions.Type` (`mcq_single`|`code_completion`|`output_trace`|`essay`|
  `practical`), `BlanksJSON`, `ExpectedAnswerJSON`, `QuizVariants`
  (Model A/B/C/D). Correct answers stay server-side. Acceptance scenario 12 +
  test entry added. Task integrity flag (`ai`/`copied`) per student per task
  via `Task N Source` column — chips in UI, grade unchanged, write queue, freeze
  on finalize.

## Spec implementation plan written (2026-12-02) — planning only, no code changed

- **`docs/spec-implementation-plan.md`** — new persisted plan covering the 8
  supplied functional areas: (1) Sheets source-of-truth + fake mirror, (2) quiz
  bank/question management, (3) interview timed exam or manual grading with
  Approved/Rejected/Waitlist, (4) system_admin-only round allocation, (5)
  National-ID-keyed student profiles + certificates, (6) classrooms with Final
  Quiz/Final Project + dynamic Quiz columns + `Not Present` attendance, (7)
  course rules incl. `minTotal` → Disqualified, (8) system_admin-only Data
  Manager + built-in `/guide`. Includes target data model (6 new settings tabs),
  migration map (M0–M7), role matrix, 7-phase order (P0–P7), exam-engine design
  (HMAC token, one write per submit), National-ID re-key strategy, test matrix,
  risks, and open decisions.
- **`.ai-sync/ACTIVE_STATE.md`** — notes the plan file + blocker (live/fake
  spreadsheet links not in repo) under next targets.
- **`docs/data-sources.md`** (2026-12-02) — records the two live sources
  (`MAIN_SPREADSHEET_ID`, `SETTINGS_SPREADSHEET_ID`) with IDs redacted; user
  links matched existing `.env.local` values. No fake mirror exists yet.
- No production code touched. Plan awaits user approval before P1 starts.
- **Decisions locked (2026-12-02):** two live files, no fake mirror; keep
  `Bonus`; `Quiz N` display-only; staff-authenticated kiosk exam. User chose to
  review the plan further before coding.

## Repository access (2026-11-24)

- **Repo made public (2026-11-24)** — visibility flipped from private to public
  at the user's request. Pre-flip scan of tracked files found no real secrets:
  `.env.local` is untracked; only `.env.example` placeholders and documented
  `@iti.local` test accounts are committed.
- **Public-exposure verification (2026-11-24)** — confirmed the real API keys
  are not public: `.env.local` never entered Git history, is absent from the
  public GitHub tree, and its raw URL returns 404. Tracked HEAD has no
  real-looking `sk-*` values or private-key headers; historical `sk-` matches
  were CSS/React keys, lockfile text and graph-cache artifacts. Only placeholder
  values and documented `@iti.local` test credentials are exposed.
- **Org transfer + Admin collaborator (2026-11-24)** — transferred the repo
  (private at the time) from `Ahmed-Eladham/iti-system` to
  `iti-course-manager/iti-system` (new owner: the `iti-course-manager` GitHub
  organization). The initial Write
  invitation (`346082156`) was deleted and `Mohamed-Rashwan-Bonus` re-invited
  with **Admin** permission (invitation `346085165`, pending acceptance).
  Admin/Maintain were rejected with HTTP 422 while the repo was on a personal
  account; organization ownership makes granular roles available. Local
  `origin` remote and `.ai-sync/` URL references updated accordingly.

## Latest cycle — pushed to GitHub (2026-11-24, commit `b3cdd17`)

- **GitHub push (2026-11-24)** — added remote `origin` =
  `https://github.com/iti-course-manager/iti-system.git`; pushed the full working
  tree as one sweep commit `b3cdd17` (347 files) using `--force-with-lease`
  to replace GitHub's auto-generated placeholder `Initial commit`.
  `.next-verify/` (1.46 GB) added to `.gitignore`; full `graphify-out/`
  (116 MB) included per user choice. `main` tracks `origin/main`, tree clean.
- **Graphify knowledge graph generated (2026-10-30)** — installed Graphify CLI
  v0.9.97 via `uv tool install graphifyy`, ran `graphify . --code-only` +
  `graphify cluster-only`. Outputs: `graphify-out/graph.json` (96,611 nodes,
  138,050 edges, 4,944 communities), `graphify-out/GRAPH_REPORT.md`,
  `graphify-out/graph.html`. Built from commit `0bc0bdc3` (fresh). Validated
  Classrooms, Interviews, Profile, Data Manager modules and `--theme-accent`
  theming via community hubs. **Blocker resolved:** Graphify CLI now installed
  at `C:\Users\AhmedEladham\.local\bin\graphify` (add to PATH or invoke via
  `$env:PATH = "...\.local\bin;$env:PATH"`).
- **Code quality fixes (2026-10-30)** — fixed server/client boundary violations
  and duplicate type in grades/classroom:
  - `lib/roundData.ts` — added `ProjectSyncReport` type (shared neutral module)
  - `app/(dashboard)/grades/actions.ts` — `StudentGrade` import → `~/lib/roundData`
  - `app/(dashboard)/grades/grades-client.tsx` — removed duplicate `StudentGrade`
    type; `ProjectSyncReport` import → `~/lib/roundData`
  - `app/(dashboard)/grades/grades-manager.tsx` — `StudentGrade` import →
    `~/lib/roundData`
  - `app/(dashboard)/classroom/classroom-table.tsx` — `ProjectSyncReport` import
    → `~/lib/roundData`
  - Verified: `tsc --noEmit` clean, eslint clean, all 256 tests pass

- **Multi-agent sync system (2026-10-30)** — added `.ai-sync/`
  (ARCHITECTURE/ACTIVE_STATE/CHANGELOG) + `AGENT_RULES.md` handshake protocol;
  handshake pointer embedded at the top of `AGENTS.md` (auto-loaded by
  OpenCode + Claude via `CLAUDE.md @AGENTS.md`) so fresh sessions trigger it
  automatically.
- **Dashboards rebuilt for live data + analytics wave 2 (2026-10-30)** —
  `lib/dashboardStats.ts` + `lib/dashboardOverview.ts` +
  `components/dashboard/dashboard-sections.tsx`; admin/coordinator pages
  rewritten, new `app/(dashboard)/instructor/page.tsx`. Added: interview
  funnel, registration trends, round component averages, assignment expiry,
  staff coverage, finalization history, sync-health chip, CSV export,
  global search (`components/layout/global-search.tsx` + `api/search`),
  SSE dashboard-refresh (`api/stream` + `dashboard-live-refresh`), activity
  feed (`ActivityLog` tab), disqualification breakdown, attendance day
  sparklines, percent-of-max grade distribution (stored `WeightsJSON`),
  data-quality widget, interviewer scoreboard, profile gaps, ops strip.
  Ambassador leaderboard dropped (feature cancelled — no ambassador column).
- **Round settings engine** — per-round overrides (`RoundSettings` tab):
  task mode binary/numeric, taskMax, disqualifier thresholds (absences,
  missed tasks, quizMin, optional projectMin), quiz/project ceilings.
  `lib/roundSettings.ts` (pure) + `roundSettingsStore.ts` (IO); legacy
  defaults preserved exactly. Classroom grid + status engine consume it.
- **Student 360° career modal** — `lib/studentCareer.ts` joins applications
  with round enrollments on the normalized phone; `StudentNameButton` modal
  wired into classroom, grades, interviews allocator, data manager, and
  dashboard sections (staff-only; PII rules respected).
- **Quiz grade sync** — `lib/quizScore.ts` + `lib/quizGradeSync.ts` pull
  "15 / 20"-style scores from the external Google Form Quiz sheet and map
  them to round tabs by phone (unmatched rows reported, never dropped).
- **Dynamic appearance system** — per-user theme (dark/light), animations
  toggle, accent color (`SystemUsers` K/L/M via `lib/appearance.ts`);
  `app/globals.css` tokens (`--theme-accent`, `--color-itiAccent`,
  color-mix opacity) drive it at runtime; validated by
  `validateAppearancePrefs`.
- **System admin settings page** — `app/(dashboard)/admin/settings/` edits
  `.env.local` safely (`lib/envSettings.ts`): whitelisted keys, secrets
  masked and never rendered (`HIDDEN_KEYS`).
- **Data Manager advanced tools** — quick filter bar, advanced filters,
  saved presets, analysis panel (`dataManagerAnalyze.ts`), report templates
  with PDF export (`dataManagerReportTemplates.ts`, `dataManagerPdf.ts`,
  jspdf + jspdf-autotable).
- **Write queue hardening** — `lib/sheetsWriteQueue.ts` FIFO (~50 writes/min)
  + job summaries (`api/queue-summary`, sync-health chip), merged batch
  writes for finalize, `dashboard-update` SSE scopes.
- **AI Cleaner retired** — `app/(dashboard)/ai-cleaner/` deleted (legacy
  Gemini-based tooling); `GEMINI_API_KEY` remains in env editor as legacy
  field.

## Committed baseline (for context; newest first)

- `0bc0bdc` classroom overhaul, project sync (Evaluation Form → round tabs),
  write queue and Sheets quota hardening (~50 writes/min).
- `dd1b55e` opencode tooling bundle (commands, skills, agents, instructions).
- `03dfcf7` / `08b2524` data-manager "Add New Record" freeze fixes (client modal).
- `b289a8f` aggressive memoization of Google Sheets API calls (429 kills).
- `02eb04e` / `fd07a89` ai-cleaner JSON parsing hardening (pre-removal).
- `646f527` React keys fix, SSE error suppression, optimistic staff assignment.
- `914baab` admin analytics chart layout + aggregation refinement.
- `3f3b046` optimistic interview status tracking + physical sheet sync.
- Earlier: interview triage redesign → 3-stage status tracking
  (Pending triage / In interview / Settled), robust filtering, dynamic
  rounding of interview sheet columns (`c2bb135` `9343129` `3a3c9f6`
  `6a7fd54` `1aefa50`).

## How to append

```
- **Feature name (YYYY-MM-DD)** — what + where (files). One bullet even if
  multi-file; split only if genuinely separate changes.
```
