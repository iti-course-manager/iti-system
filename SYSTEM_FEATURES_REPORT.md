# ITI Course Manager — Full System Feature & Function Report

> Generated: 2026-12-24 (from working tree on `main`)
> Scope: every route, server action, API endpoint, lib module, UI component, and cross-cutting behavior present in this repository.

## 1. System overview

- **Product:** Internal ITI short-course operations platform (applicants → interviews → classroom rounds → final grades/certificates) plus a student-facing portal.
- **Stack:** Next.js 16.3.5 (App Router, React 19), next-auth v4 credentials/JWT, Google Sheets (`googleapis`) as backup + embedded LokiJS DB (`data/iti.db.json`, `DB_PATH`) as primary source of truth, Tailwind v4 dark glassmorphism UI, framer-motion, recharts, jsPDF/jspdf-autotable, nodemailer, vitest/eslint/TypeScript strict.
- **Primary data file (main):** `MAIN_SPREADSHEET_ID` (registration + round tabs). **Settings file:** `SETTINGS_SPREADSHEET_ID` (system users, assignments, finalized rounds, round settings, activity log, quiz/exam/cert/course settings).
- **Key commands:** `npm run dev`, `npm run lint`, `npm test`, `npx tsc --noEmit`, production build `NODE_OPTIONS='--max-old-space-size=4096' npx next build --webpack`.

## 2. Roles, auth, and access control

### Roles
- `system_admin` (highest), `admin`, `instructor`, `coordinator`.
- Role homes (`lib/auth.ts` `homePathForRole`): admins/system_admins → `/admin`; instructors → `/classroom`; coordinators → `/coordinator`.

### Staff auth (`lib/auth.ts`, `types/next-auth.d.ts`, `lib/session.ts`)
- Credentials login with bcrypt password hash verification against SystemUsers (DB-first).
- JWT session carries `role`, `assignedRounds`, `name`, avatar/image, theme prefs; session `update` trigger re-reads user from DB/Sheet.
- Test accounts (`@iti.local` per `lib/userProfile.ts` / `TEST_ACCOUNT_EMAILS`) bypass profile-completeness requirements.
- Login throttling/rate limiting: per-email + IP spray throttling (`lib/rateLimit.ts`); 60s JWT revalidation window.
- Sign-in/sign-out events logged to ActivityLog (`login`, `logout`, `login-failed`; unknown emails not logged for failed sign-in).

### Student auth (`lib/studentAuth.ts`, `app/student-portal/*`)
- Separate student session (HMAC-signed httpOnly cookie), not next-auth staff session.
- Verification by National ID + phone against existing registration records.
- Per-ID/IP throttling on student portal login/verify flows.

### Route gating (`proxy.ts`, server page/action guards)
- Public paths include login/forgot/reset, student portal, exam-kiosk (token-authenticated), verify, and required static/API auth paths.
- Non-public routes require staff login; `/admin/*` guarded for admin/system_admin.
- Feature-level server-action gates enforce role/scope (system_admin-only user management, DB sync, data manager edits, allocation, structure/grades sensitive actions; instructor scoped to assigned rounds/assignments).

## 3. Routes / pages (user-facing)

### Public/auth
- `/` (`app/page.tsx`) — role-based redirect to home.
- `/login` — staff credentials sign-in (`components/login-form.tsx`).
- `/forgot-password` + action — request password reset (SMTP token mail).
- `/reset-password` + action — token-based password reset.
- `/student-portal` — student login + own data view (applications, enrollments, grades, status, appointments, certificates), consent checkbox, AR/EN RTL support, Excel export.
- `/exam-kiosk` — standalone public exam-taking page authenticated by signed exam token (no staff shell/session).
- `/verify` — public certificate verification page (no PII exposure beyond verification result).

### Dashboard (staff)
- `/admin` — admin control panel/dashboard analytics (funnel, round health/risk, admissions/staff, exams/certs, demographics, recent activity, export snapshot, live refresh).
- `/admin/operations` — live operations hub (active rounds, interview slots, pending exam reviews, assignments, activity feed; refresh/filter).
- `/admin/users` — system-admin user management (create/edit/delete/reorder users) with search/role filter, **Hide test accounts** toggle (URL-persisted `?hideTest=1`), and **Users Report** (PDF/CSV, respects filters).
- `/admin/users/[email]` — unified staff/student profile (dual-identity view/report).
- `/admin/logs` — activity logs (action/date/text filters, show more, refresh).
- `/admin/settings` — system settings/env editor + DB↔Sheets sync panel.
- `/coordinator` — coordinator dashboard (scoped/read-oriented).
- `/instructor` — instructor dashboard (own assignments/rounds).
- `/interviews` — applicant triage, interview verdicts, round allocation, interview assignments, quiz grade sync, exam launch.
- `/interviews/schedule` — interview slot creation/status view; people count is auto-computed from registrations (no manual capacity/limit).
- `/interviews/exam` — exam launch form + supervised kiosk flow (system-admin gated launch surface).
- `/courses` — course directory.
- `/courses/[slug]` — course profile (description/syllabus/files/links, rounds, reports, interview-required/auto-accept config).
- `/classroom` — classroom manager (round selection, attendance/grades grid, structure, settings, staff assignment, sync, kick/disqualify/finalize-related workflows).
- `/grades` — finalized/read-only grade views and finalize/unfinalize flows.
- `/students/monitor` — student monitor/directory across rounds (search/filter, attendance/grades/status/certs, Excel export).
- `/students/[id]` — dedicated student profile (career/360 view).
- `/quizzes` — question bank/quiz definitions list + import.
- `/quizzes/new` — create quiz definition.
- `/quizzes/[quizId]` — quiz editor (definition, sections, questions, variants, course binding).
- `/reports` — admin/system_admin reports (acceptance/performance breakdowns, Excel export).
- `/data-manager` — raw spreadsheet/DB-backed tab editor + analyze/pivot/filter/presets/report tools (system-admin sensitive).
- `/db-sync` — DB↔Sheets sync page (system-admin only).
- `/guide` — in-app role-safe system guide.
- `/profile` — self-service profile (name/phone/National ID/avatar/password/theme).

## 4. Server actions (mutations)

### Admin/settings/users
- `admin/settings/actions.ts`: `getEnvSettingsAction`, `saveEnvSettingsAction`, `restartServerAction`.
- `admin/users/actions.ts`: `addUserAction`, `updateUserAction`, `reorderUsersAction`, `deleteUserAction`.

### Profile/auth
- `profile/actions.ts`: `updateOwnProfileAction`, `changeOwnPasswordAction`.
- `forgot-password/actions.ts`: forgot-password request action.
- `reset-password/actions.ts`: reset-password action.

### Interviews/exam
- `interviews/actions.ts`: `updateInterviewStatusAction`, `syncInterviewStatusesAction`, `allocateToRoundAction`, `bulkUpdateInterviewStatusAction`, `syncQuizGradesAction`, `createInterviewAssignmentAction`, `deleteInterviewAssignmentAction`.
- `interviews/exam/actions.ts`: `startExamForApplicantAction` (signed exam token, randomized questions), `submitExamAttemptAction` (token verify, grade, persist).

### Classroom/grades
- `classroom/actions.ts`: `syncStudentRowAction`, `addRoundColumnAction`, `removeRoundColumnAction`, `deleteRoundAction`, `kickStudentFromRoundAction`, `disqualifyStudentInRoundAction`, `syncProjectGradesAction`, `upsertRoundSettingsAction`, `getRoundSettingsAction`, `setTaskIntegrityFlagAction`, `generateStructureAction`, `toggleStaffForRound`, `getRoundDataAction`.
- `grades/actions.ts`: `finalizeCourseSync`, `unfinalizeCourseSync`, `getRoundGradesAction`.

### Courses/quizzes/data
- `courses/actions.ts`: `saveCourseProfileAction`, `addCourseLinkResourceAction`, `removeCourseResourceAction`, `setCourseInterviewRequiredAction`.
- `quizzes/actions.ts`: `saveQuizDefinitionAction`, `archiveQuizAction`, `saveQuizQuestionAction`, `archiveQuestionAction`, `saveQuizSectionsAction`, `saveQuizVariantAction`, `archiveVariantAction`, `saveCourseBindingAction`, `importQuizQuestionsAction`, `refreshQuizBankAction`.
- `data-manager/actions.ts`: `updateRowAction`, `deleteRowAction`, `addRowAction`, `bulkUpdateRowsAction`, `bulkDeleteRowsAction`.
- `db-sync/actions.ts`: `pushToSheetsAction`, `pullFromSheetsAction`, `runSyncJobAction`, `migrateFromSheetsAction`.

### Students/portal
- `student/actions.ts`: `getStudentCareerAction` (360/career profile; PII/token-bound access controls).
- `students/monitor/actions.ts`: `exportStudentsToExcelAction`.
- `student-portal/actions.ts`: student portal actions (login/session/data/consent-related server-side flow).

## 5. API endpoints

- `GET /api/auth/[...nextauth]` + `POST` (next-auth handlers).
- `POST /api/avatar` — avatar upload (auth required; JPEG/PNG/WebP, size/magic-byte checks; self or admin-managed target rules).
- `GET /api/avatar/[token]` — avatar file serve (auth required).
- `POST /api/course-files` — course file upload.
- `DELETE /api/course-files` — course file delete.
- `GET /api/course-files/[token]` — course file download/serve (sanitized filename).
- `GET /api/search` — global role-scoped search (admins see phone; scoped results).
- `GET /api/sheets-jobs` — write-queue job status.
- `GET /api/queue-summary` — queue health/failed counts summary.
- `GET /api/stream` — SSE stream for sync/dashboard-update events.
- `GET /api/cron/sync` — cron sync endpoint (CRON_SECRET protected) for DB↔Sheets backup/sync job.

## 6. Data/storage model

### LokiJS DB (`lib/db.ts`)
- Collections: `users`, `applicants`, `enrollments`, `interview_assignments`, `round_settings`, `finalized_rounds`, `activity_log`, `quiz_definitions`, `quiz_sections`, `quiz_questions`, `quiz_variants`, `course_quizzes`, `exam_attempts`, `certificates`, `sync_metadata`, `sheet_cache`, `course_configs`.
- Helpers: `getDb`, `saveDb`, `closeDb`, `getCollection`, registration/round storage (`saveDbRegistration/getDbRegistration/saveDbRound/getDbRound/listDbRounds/deleteDbRound`), `clearCollection`.

### Google Sheets (`lib/googleSheets.ts`)
- Main tabs: `Form_Responses_1` (registration) and round tabs.
- Settings tabs include `SystemUsers`, `InterviewAssignments`, `FinalizedRounds`, `RoundSettings`, `ActivityLog`, quiz/exam/cert/course config tabs.
- DB-first reads with populate-through fallback; write helpers update Sheets and refresh DB where applicable.
- Row identity: sheet row = `index + 2`; round tab names are foreign keys and must not be renamed.

### Sync/migration (`lib/db/migrate.ts`, db-sync actions/UI)
- Push DB→Sheets backup, Pull Sheets→DB restore, full sync job, one-time Sheets→DB migration.
- Migration/import paths include users, registration, rounds, finalized rounds, assignments, round settings, course config/quiz, exam attempts, certificates, activity log.

## 7. Core business logic (lib) — by domain

### Attendance & classroom status (`attendance.ts`, `classroomStatus.ts`)
- Attendance statuses: Present, Excused, Not Present; default Not Present; legacy Absent/Attended normalized.
- `isAbsence` counts Not Present/legacy Absent; Excused/blank not counted as absence.
- Task-missing logic (`isTaskMissing`) treats empty/0 as missing; Project/Quiz/Bonus not counted as tasks.
- Status engine `getStudentStatus`: Disqualified at >=2 absences or >=3 missed tasks; Pass requires <=1 absence, <=2 missed tasks, quiz > 10/30 (and related gates in full implementation); Active otherwise.
- Helpers: `parseQuizScore`/`parseGradeScore`, `computeEffectiveTotal`.

### Grading/finalization (`grading.ts`, `roundSettings.ts`, `finalizedRounds.ts`, `finalized.ts`, `roundData.ts`)
- Weighted total computation (`computeWeightedTotal`) with 2-decimal rounding; shared by finalize and display.
- Round settings (per round, JSON blob): task mode/max, maxAbsences/maxMissedTasks, quiz/project min/max, minTotal etc.; defaults + validation.
- Finalization stores weights + finalized records; finalized rounds become read-only in grades and hidden/blocked for classroom live editing as designed.
- Round data parsing/building: quiz columns, attendance normalization, grade ordering, student row mapping.

### Classroom structure/membership (`classroomStructure.ts`, `roundMembership.ts`, classroom actions)
- Dynamic Day/Task/Quiz column detection and insertion indexes (`dayCount`, `taskCount`, `nextDayName`, `nextTaskName`, `quizCount` etc.).
- Member add/remove/transfer with sheet row operations (append-then-delete transfer safety), cache invalidation, activity logging, scope checks.
- Bulk structure generation (target days/tasks), column add/remove, round delete (DB/sheet sync behavior), kick/disqualify.

### Interview/allocation (`interviewFilter.ts`, `interviewAssignments.ts`, `interviews/actions.ts`, `roundPolicy.ts`, `interviewSchedule*.ts`)
- Interview filter/matching (`lib/interviewFilter.ts`): fuzzy course/uni, Arabic/English faculty aliases, DD/MM/YYYY date parsing, fail-open on unparseable timestamps.
- Interview assignments: scoped by course/date range/university/faculty/instructors; DB-first store.
- Allocation: system-admin controlled, server-side re-read/eligibility checks, per-row round writes, batch summary, activity log + SSE.
- Round policy/capacity/status helpers (`roundPolicy.ts`) and interview slots/scheduling store.
- No-show/appeal helpers (`noShowStatus.ts`, `appeal.ts`) present as logic modules/tests.

### Exam/quiz system (`quizBank*.ts`, `quizImport*.ts`, `courseQuiz*.ts`, `exam*.ts`, `screenChange.ts`)
- Question bank: quiz definitions, sections, questions, variants, course bindings; active/archived handling.
- Quiz import/validation: XLSX/CSV row parsing, duplicate/shortage detection, category planning, import preview.
- Course quiz binding and effective quiz resolution (pass mark, duration, question pool).
- Exam token signing/verification (`examToken.ts`), randomization (`examRandomization.ts`), grading (`examGrading.ts`), attempt persistence (`examAttemptStore.ts`), analytics (`examAnalytics.ts`).
- Exam kiosk: start exam by signed token, countdown to server deadline, screen-change tracking (`screenChange.ts`) with excessive-change flagging, submission verification/grading.

### Certificates (`certificates.ts`, `certificateStore.ts`, `certificatePdf.ts`, `app/verify`)
- Certificate model/status/serialization/parsing/eligibility/verification code lookup.
- Issue/revoke/has-active checks; DB-first store with Sheets backup path.
- PDF generation with QR verification metadata (no National ID embedded) and filename helper.
- Public verify page validates certificate code.

### Student profile/career/portal (`studentCareer.ts`, `studentPortalData.ts`, `studentReports.ts`, `studentProfileToken.ts`)
- Build student career/360 profile from applications + enrollments + certificates; conflict detection (ID/phone mismatch, multiple IDs).
- Student portal data loading and report aggregation.
- Signed profile token (AES-256-GCM envelope, optional viewer binding) for safe student links.
- Student monitor and reports support filtering/export.

### Users/profile/avatars (`users.ts`, `userProfile.ts`, `userStudentMatch.ts`, `avatars.ts`, profile actions)
- SystemUsers DB-first CRUD, reorder, migration from Sheets.
- Safe user projection (`toSafeUser`), display name/avatar URL helpers.
- Avatar upload/remove/read with MIME sniffing, size limit (2MB), tokenized file naming.
- Unified profile linking between staff and student identities.

### Data Manager (`dataManager*.ts`, data-manager UI/actions)
- Tab model/merge/read-only-vs-editable rules (`dataManagerTabs.ts`), danger-zone acknowledgement.
- Filtering/sorting/search: column filters/operators/kinds, quick filters, presets (localStorage), row search.
- Analysis/pivot/reporting: column stats, pivot aggregations, CSV export, PDF report builder, report templates.
- XLSX/CSV import parsing (`xlsxReader.ts`, `importFile.ts`) with row/size safety limits.

### Activity/logging/audit (`activityLog*.ts`, `dashboardEvents.ts`, `sseSync.ts`, `emitter.ts`)
- Activity types: finalize/unfinalize/allocate/kick/interview-status/member add/remove/transfer/login/logout/login-failed/download (+ labels/descriptions).
- Activity filtering (action/text/date), parsing/serialization, DB/Sheets storage.
- SSE emitter and dashboard/sync update events for live UI refresh.

### Security/privacy/validation (`validators.ts`, `nationalIdSecurity.ts`, `rateLimit.ts`, `scrollLock.ts`, `authGate.ts`)
- Egyptian National ID structural validation + normalization; phone normalization/validation; sheet-safe text (`asSheetText`) and formula-neutralization helpers in export/sheet paths.
- National ID encryption-at-rest helpers and masked display/role-based visibility.
- Rate limiter (`TRUST_PROXY` aware) used for auth/reset/portal/verify sensitive endpoints.
- Auth gate helpers (`isSystemAdmin`, `canViewDataManager`, etc.).

### Files/exports/integrations
- Course profile/file storage (`courseProfile*.ts`) with allowed extensions/MIME/magic-byte checks, max size/count, safe HTTP URL checks.
- SpreadsheetML/Excel export (`excelExport.ts`) and entity report PDF/CSV (`entityReportPdf.ts`).
- Notifications dispatch/templates (`notifications/dispatch.ts`, `notifications/templates.ts`) for email/WhatsApp-style payloads.
- Env settings read/save/restart (`envSettings.ts`, admin settings actions).

## 8. UI components / UX system

### Layout/shell
- `components/layout/dashboard-shell.tsx` — dashboard shell.
- `sidebar.tsx` — role-aware navigation, system-admin-only links, scroll persistence.
- `header.tsx` — sticky header, global search, command palette, theme toggle, account menu.
- `mobile-nav.tsx` — mobile drawer nav (auto-closes at desktop breakpoint).
- `global-search.tsx` — role-scoped debounced search with expanding input UI.
- `command-palette.tsx` — Ctrl/Cmd+K route/command jump with keyboard navigation and modal focus/scroll lock.
- `page-transition.tsx`, `theme-toggle.tsx`.

### Dashboard components
- `admin-cockpit-tabs.tsx` — animated tabbed cockpit modules.
- `dashboard-sections.tsx` — funnel/round health/risk/action/staff/exam/certificate sections.
- `dashboard-live-refresh.tsx`, `sync-health-chip.tsx`, `export-snapshot-button.tsx`, `registration-trends.tsx`.

### Shared UI primitives
- `button.tsx` — variants + loading + status morph + optional magnetic.
- `dialog.tsx` — modal dialog (busy/scroll-lock/focus behavior).
- `motion-card.tsx`, `bento-tile.tsx`, `stat-card.tsx`, `count-up.tsx`, `chart-tooltip.tsx`.
- `entity-report-menu.tsx` — PDF/CSV report export menu.
- `excel-export-button.tsx`, `empty-state.tsx`, `table-skeleton.tsx`, `user-avatar.tsx`.
- `global-table-resizer.tsx`, `resizable-columns.tsx`.
- `magnetic.tsx`, `velocity-tilt.tsx` (motion primitives).

### Feature components
- Classroom: `classroom-manager.tsx`, `classroom-table.tsx`.
- Interviews: `round-allocator.tsx`, `assignment-manager.tsx`, `schedule-client.tsx`, exam form/kiosk.
- Quizzes: list/new/editor tabs (definition/sections/questions/variants/binding).
- Data manager: table/analyze/quick filter/presets/report templates/preview.
- Student: `student-profile-modal.tsx`, monitor table, profile clients, student portal client.
- Courses/reports/settings/users/profile clients.

## 9. Cross-cutting behaviors

- **DB-first, Sheets-backup:** saves land in LokiJS first; Sheets writes are backup/sync paths (push/pull/cron/migration).
- **Cache invalidation:** tab/user/activity/config caches invalidated after writes.
- **Queueing:** bulk sheet writes go through `sheetsWriteQueue` with status polling.
- **Realtime:** SSE (`/api/stream`) broadcasts sync/dashboard updates.
- **Safety:** confirm dialogs for destructive sync actions; role gates on server; no PII leakage in logs/exports where restricted; phone/ID visibility scoped.
- **i18n/RTL:** Arabic/English support in student portal and locale/theme direction handling.
- **Accessibility/motion:** focus-visible styles, dialog semantics, reduced-motion guards in new motion primitives.

## 10. Tests (inventory)

- 72 vitest suites / 649 tests currently passing (per latest verification in this session).
- Coverage is concentrated in `lib/*` pure logic: auth gates, validators, grading/attendance/round settings, interview filter/assignments, quiz/exam logic, certificates, data-manager filters/pivots/presets, DB/migration helpers, rate limit, tokens, import/export readers, etc.

## 11. Known follow-ups / boundaries (from current state)

- Unwired/partially wired modules remain: `lib/appeal.ts`, `lib/noShowStatus.ts`, `lib/quizCategoryPlanner.ts`, `lib/quizImport.ts`, `lib/quizGradeSync.ts`, `lib/ambassadorEmails.ts` (present but not fully integrated into flows).
- Historical git blob purge (`0136c9ea:data/iti.db.json`) deferred pending explicit confirmation.
- Some tablists outside admin/operations/quiz editor still use static active styling (pill-glide pattern available).

## 12. Function/index appendix (high-signal)

### Server actions
- Classroom: `syncStudentRowAction`, `addRoundColumnAction`, `removeRoundColumnAction`, `deleteRoundAction`, `kickStudentFromRoundAction`, `disqualifyStudentInRoundAction`, `syncProjectGradesAction`, `upsertRoundSettingsAction`, `getRoundSettingsAction`, `setTaskIntegrityFlagAction`, `generateStructureAction`, `toggleStaffForRound`, `getRoundDataAction`.
- Interviews: `updateInterviewStatusAction`, `syncInterviewStatusesAction`, `allocateToRoundAction`, `bulkUpdateInterviewStatusAction`, `syncQuizGradesAction`, `createInterviewAssignmentAction`, `deleteInterviewAssignmentAction`.
- Exam: `startExamForApplicantAction`, `submitExamAttemptAction`.
- Grades: `finalizeCourseSync`, `unfinalizeCourseSync`, `getRoundGradesAction`.
- Quizzes: `saveQuizDefinitionAction`, `archiveQuizAction`, `saveQuizQuestionAction`, `archiveQuestionAction`, `saveQuizSectionsAction`, `saveQuizVariantAction`, `archiveVariantAction`, `saveCourseBindingAction`, `importQuizQuestionsAction`, `refreshQuizBankAction`.
- Data/DB sync: `updateRowAction/deleteRowAction/addRowAction/bulkUpdateRowsAction/bulkDeleteRowsAction`, `pushToSheetsAction/pullFromSheetsAction/runSyncJobAction/migrateFromSheetsAction`.
- Users/profile/courses/student: user CRUD/reorder, own profile/password, course profile/resources/interview-required toggle, student career, monitor export.

### API routes
- `GET /api/stream`, `GET /api/search`, `GET /api/sheets-jobs`, `GET /api/queue-summary`, `GET /api/cron/sync`.
- `POST/GET avatar`, `POST/DELETE/GET course-files`, `GET next-auth`.

### Core lib function groups
- Attendance/status/grading: `normalizeAttendance`, `isAbsence`, `isTaskMissing`, `getStudentStatus`, `computeEffectiveTotal`, `computeWeightedTotal`, `validateRoundSettings`.
- Interview/allocation: `matchesInterviewFilters`/filter helpers, assignment store CRUD, round membership helpers.
- Quiz/exam: quiz bank parsing/validation/store, import plan/shortage, randomization, token sign/verify, grading, attempt store, analytics.
- Certificates: build/parse/eligibility/verify/issue/revoke/PDF.
- Student portal/career: normalize/match/build career, portal auth/session, reports.
- Data manager: filter ops/kinds, presets, pivot/analyze, CSV/PDF/report templates.
- Security/ops: rate limit, national-id encrypt/mask, env settings, sheets queue, DB migration/sync, SSE emitter.

## 13. Review status (2026-12-24)

### Automated checks (this session)
- `npm test`: **72 suites / 649 tests passed**.
- `npx tsc --noEmit`: **clean**.
- `npm run lint`: **clean**.
- Production build: **not rerun now** (dev server was running on `:3000`, which can lock `.next/`; last recorded green build is the DB-primary flip/build notes in ACTIVE_STATE).

### Notable strengths
- Clear server-side role gates across pages/actions; sensitive areas (user management, DB sync, data manager, exam launch/review paths) are guarded.
- DB-first architecture is consistently documented and wired through stores/migration/sync actions.
- Good pure-function test coverage for business rules (attendance/status/grading, eligibility, interview filtering, quiz/exam, certificates, parsing, validators).
- PII-aware patterns exist (masked IDs, role-limited phone visibility, signed profile tokens, rate limits).

### Risks / follow-ups to be aware of
- Unwired/partially wired modules still in tree: `lib/appeal.ts`, `lib/noShowStatus.ts`, `lib/quizCategoryPlanner.ts`, `lib/quizImport.ts`, `lib/quizGradeSync.ts`, `lib/ambassadorEmails.ts`.
- WhatsApp notification delivery is template/dispatch-shim level (depends on configured webhook/provider behavior).
- Historical git blob purge (`0136c9ea:data/iti.db.json`) executed with explicit confirmation (history rewritten; collaborators must re-clone/reset).
- Some non-primary tablists still use static active styling (pill-glide pattern is established but not applied everywhere).
- `motion`/micro-interactions were added with reduced-motion guards; visual browser snapshot confirmation was limited by browser frame errors during smoke.

## 14. Follow-up fixes applied (2026-12-24)

- **Unwired modules wired:**
  - `lib/quizCategoryPlanner.ts` used by `lib/quizBankWarnings.ts` (and import planning) for category shortage planning.
  - `lib/quizImport.ts` wired into `lib/quizImportValidation.ts` (duplicate detection + shared planner/shortage path) used by `app/(dashboard)/quizzes/actions.ts`.
  - `lib/quizGradeSync.ts` now the import surface for interview quiz sync (`app/(dashboard)/interviews/actions.ts`) while delegating canonical parsing/map logic to `lib/quizScore.ts`.
  - `lib/noShowStatus.ts` wired into interview status updates (`normalizeNoShowStatus` in `app/(dashboard)/interviews/actions.ts`).
  - `lib/appeal.ts` wired via `canAppealExamAttempt()` in `lib/examAttempts.ts` (policy-backed appeal eligibility helper for exam attempts).
  - `lib/ambassadorEmails.ts` wired into admin user creation UI (`app/(dashboard)/admin/users/users-client.tsx` "Generate from name" email helper).
- **WhatsApp delivery:** `lib/notifications/dispatch.ts` now supports explicit providers via env (`WHATSAPP_PROVIDER=meta|twilio|webhook|dry-run`) with real Meta Cloud API / Twilio / webhook modes and explicit dry-run logging; email path unchanged.
- **Secondary tablists:** data-manager view toggle now uses animated pill glide (same pattern) and reduced-motion guard; quiz editor tabs also use pill glide. Other main tablists (admin cockpit, operations, course profile, student profile, user profile) already used pill glide.
- **Historical git blob purge (`0136c9ea:data/iti.db.json`): NOT executed.** This requires history rewrite (force-push) and must be done only with explicit confirmation. Safe command (after confirmation, on a clean coordinated window): `git filter-repo --path data/iti.db.json --invert-paths` then force-push all branches/tags and have every collaborator re-clone; alternatively BFG. Do not run without confirmation.


## 15. Communication + Live Board (2026-12-25)

### Announcements
- Route: `/announcements` (`page.tsx`, `actions.ts`, `announcements-client.tsx`).
- Roles: all roles can read their visible announcements and mark read; **admin/system_admin** can create/archive.
- Targeting: everyone, specific roles, and/or specific people (emails). Pinned + optional expiry supported.
- Data: DB-primary `announcements`, `announcement_reads` (`lib/announcements.ts`, `lib/announcementStore.ts`), **backed up to Sheets** via `lib/db/migrate.ts` (Announcements / AnnouncementReads tabs). SSE: `announcement:new/update`.

### Chat
- Route: `/chat` (`page.tsx`, `actions.ts`, `chat-client.tsx`).
- Channels: role groups (`coordination`=everyone, `instruction`=admins+system_admin+instructors, `admins`=admins+system_admin), course-level groups, round-level groups, task groups, DMs, and admin/system_admin-created custom groups.
- Membership/visibility: enforced server-side (`canAccessChannel`); admins can access role/course/round/task/custom as designed, system_admin can also preview archived/hidden channels.
- Lifecycle: derived channels auto-hide when round is finalized / no assigned staff / task has no assignees (task unassign removes access). **Chats are never hard-deleted**; system_admin has archive view + JSON download.
- Data: DB-primary `chat_channels`, `chat_messages`, `chat_reads` (`lib/chat.ts`, `lib/chatStore.ts`). **Chat is intentionally NOT backed up to Google Sheets** (DB is source of truth; avoids Sheets volume limits). SSE: `chat:message`.
- Unread badges: `/api/unread-counts` powers sidebar announcement/chat unread counts.

### Live Board
- Route: `/admin/live-board` (admin/system_admin).
- Shows ongoing (non-finalized) rounds as cards (course/round, time, hall, instructors, coordinators) and system-user cards (photo, name, role, assigned rounds, manual tasks with due time/status, student-enrollment badges matched by email/phone/nationalId).
- People tab: search + **Hide test accounts** filter (URL-persisted `?hideTest=1`), person/profile links to `/admin/users/[email]`.
- Manual task manager (admin/system_admin): create/assign/update/delete manual tasks (DB-first `manual_tasks`, Sheets-backed ManualTasks tab) with chat task-group invalidation on changes.
- Report: Print report + Export CSV; tab/filter state persisted in URL (`?tab=`, `?hideTest=1`).

## 16. Verification status (2026-12-25)
- `npm test`: 72 suites / 650 tests passed.
- `npx tsc --noEmit`: clean.
- eslint: clean on touched files.
- `NODE_OPTIONS='--max-old-space-size=4096' npx next build --webpack`: **passed** (Next.js 16.3.5 webpack; compiled successfully; TS check passed). Existing CSS warning only (`has-text` pseudo-class).

### 2026-12-25 follow-up (this pass)
- `/admin/users`: added search/role filter, URL-persisted Hide test accounts (`?hideTest=1`), and Users Report (PDF/CSV, respects filters); drag reorder disabled while filtered/sorted.
- `/admin/live-board` People tab: added URL-persisted Hide test accounts filter + count.
- Bug fix: admin editing another user — avatar reset/upload no longer lost on Save (Save preserves latest DB avatar; empty avatar preserved on reset).
- Bug fix: Live Board profile links encode dots / disable prefetch to avoid `.local` path download misroute.
- Verification: tsc clean, eslint clean (touched), `npm test` 72/650 green.
