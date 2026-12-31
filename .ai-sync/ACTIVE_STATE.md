# ACTIVE_STATE.md — it works / it's broken / what's next

> **Protocol:** Read this before starting work. Update it when you finish.
> This file is the live pulse of the repository. If reality and this file
> disagree, fix the file in the same task.
>
> Verified: 2026-12-30, against the working tree.

---

## ⚠️ Working-tree status

`main` local branch is ahead of origin (unpushed commits from prior slices) and
this working tree adds the incremental multi-instance redesign foundation.
**Do not scale past one Node process yet** without verification: LokiJS remains
the default live DB (`DATA_BACKEND=lokijs`). Postgres/Redis/S3 paths are
env-gated and partially cut over. Local dev `.env.local` is configured for
`DATA_BACKEND=postgres` (Docker Postgres/Redis/s3mock running, migrations
applied, Loki data imported) but the running app must be restarted to pick it up.

**Navigation performance optimization (2026-12-30):** Added `app/(dashboard)/loading.tsx` skeleton for instant route transitions; moved persistent ambient backdrop + `<Sidebar>` + `<Header>` into `app/(dashboard)/layout.tsx` with `components/layout/dashboard-title-context.tsx` so navigating between tabs no longer remounts the shell or re-fetches `/api/unread-counts` / `/api/notifications`; added React `cache()` session dedup (`getCachedSession`) in `lib/session.ts`; switched `lib/auth.ts` JWT revalidation to single-user `getSystemUserFromDb()` with `REVALIDATE_MS = 15_000`; switched `lib/roleStore.ts` `getRoleDefinition()` to keyed `getDocument()`; stopped `getUnreadChatCount()` from running `ensureDerivedChannels()`; added SQL-filtered `listEnrollmentsForRound()` in `lib/server/db/documentStore.ts` used by `lib/db.ts` (`getDbRound`/`saveDbRound`/`deleteDbRound`); made `getMainSheetTabs()` DB-first with deduplicated background Sheets refresh (and exported `getMainSheetTabsDirect()` for `lib/db/migrate.ts`). Verified: `npx tsc --noEmit` (0 errors), ESLint on touched files (0 errors, 0 warnings), `npx vitest run --maxWorkers=2` (**87/87 files, 732/732 tests passed**).

**Full-system review remediation (2026-12-30, Batches 1–4):** All critical/high/medium/low findings applied — auth/sessionVersion revocation + mobile token bulk revocation (`revokeAllMobileTokensForUser`), RBAC hardening (`db-sync` & `admin/roles` `system_admin`-only, no widening via `sessionPermissions` when `customPermissions` supplied; note: “immutable built-in roles” from this pass was superseded 2026-12-31 — system_admin may edit built-in role permissions except `system_admin`), DM & round chat access checks, SSE opaque pings & 5m lifetime cap, instructor scope check on `fileExamAppealAction`, student OTP cooldown/sweep/rate limits + latest email lookup, Postgres cutover fixes (`saveDbRegistration`/`saveDbRound`/`finalized_rounds` spread inversion, `\x00`-free enrollment keys, PG-aware helpers in `lib/db.ts`, `INSTANCE_ID = randomUUID()` in `lib/emitter.ts`, TTL cache bypass on `pgDocumentsEnabled()`, expired `running` lease reclaim in `syncJobStore`, `sheetFieldIndices` in `dbReconcile`, atomic Redis Lua rate limiter, PG transactions in `courseProfileStore`, `jobId` returned on >100 allocation), UI/hydration/a11y fixes (`DashboardShell` on `/notifications`, `<Dialog>` migration in `chat-client.tsx`, deterministic UTC timestamps, `MotionCard`/`AdminCockpitTabs` SSR safety, `MobileNav`/`CommandPalette` permission filtering & focus traps, un-nested course card links, `MultiFilterDropdown` outside-click, `CountUp` strict numeric check, DB-primary copy alignment), control-byte cleanup across `.ai-sync/*.md`, `.env.example`/`README.md`/`package.json` (`next build --webpack`), dead `velocity-tilt.tsx` removed, and 6 regression test updates/additions. Verified: `npx tsc --noEmit` (0 errors), `npx vitest run --maxWorkers=2` (**87/87 files, 732/732 tests passed**), `npx eslint . --max-warnings=0` (0 errors, 0 warnings).

**Dev hydration & Live Board fix (2026-12-30):** `next.config.ts` CSP now permits `'unsafe-eval'` and `ws: wss:` in dev only (production remains strict); `components/layout/header.tsx` uses plain `<header>` (never stuck at `opacity: 0`); `app/(dashboard)/admin/live-board/live-board-client.tsx` uses instant local state + `history.replaceState`, hardened CSV download, and `try/catch` on task actions.

## Current task (2026-12-30) — multi-instance cutover hardening ("fix everything" pass)

- **DB/migration PG-aware:** `lib/db/migrate.ts` now uses PG-aware document helpers (`dbFindAll/dbFindOne/dbUpsert/dbPruneMissing/dbSave`) for settings/users/assignments/logs/quizzes/certificates/site-settings/finalized rounds/course configs/manual tasks; ends with `dbSave()` (no-op on PG). `syncSheetsSourceToDb()` remains ingest-only for `Form_Responses_1` + round tabs and ends with `dbSave()`. `syncAllFromDbToSheets()` still skips Form_Responses_1/round tabs (never overwrite Sheets-source intake tabs) and uses DB-aware reads.
- **DB core helpers PG-aware:** `lib/db.ts` `getSyncMeta/upsertSyncMeta/getDbRegistration/saveDbRegistration/saveDbRound/getDbRound/deleteDbRound/listDbRounds/saveDbRegistrationHeaders/upsertCourseConfigInDb` now route through `pgDocumentsEnabled()` + `collection_documents`/sync metadata; Loki remains fallback.
- **Rate limit persistence PG-aware:** `lib/rateLimit.ts` loads/flushes persisted buckets via Postgres `collection_documents` (`rate_limits`) when `DATA_BACKEND=postgres`, else LokiJS. Redis async limiter remains the shared counter when `REDIS_URL` is set.
- **Durable sync job queue (cron):** added `lib/server/syncJobStore.ts` (DB-backed queue in `collection_documents`/Loki fallback) with idempotency key, lease claim (`lockedBy/lockedUntil`), attempt count, retry backoff, and job status (`queued|running|succeeded|failed|dead`). `app/api/cron/sync/route.ts` now enqueues/claims jobs (`x-idempotency-key` or hourly bucket), records durable status/result, and keeps Redis distributed lock + existing sync logic. Cron backup/divergence reads now use PG-aware collection reads.
- **Validation (this pass):** `npx tsc --noEmit` clean; `npm run lint` clean; `npm test` green (85 files, 726 tests). `next build --webpack` not run (node processes present / known OOM risk in this env).
- **Interview schedule UI (this pass):** /interviews/schedule no longer takes manual capacity; people count is auto-computed from registrations (course+round match) and shown as automatic count (no limit).
- **Tooling setup (this pass):** EGM adapted for OpenCode, Strix skills installed, FreeLLMAPI Docker+MCP configured, Agent Reach installed (official), Anthropic feasible skills adapted, OpenCode commit/feature-dev/review-pr commands+agents added.
- **Skill prune (this pass):** pruned `.opencode/skills/` 343 → 44 kept + 6 new repo skills (`nextjs-16-app-router`, `drizzle-postgres`, `iti-sheets-postgres-sync`, `nextauth-security`, `tailwind-v4`, `vitest-testing`) = 50; 299 moved to reversible archive `~/.agents/skills-archive/iti-system-prune-2026-12-31/`. Strix deduped to repo copy only (`.agents/skills/`, 9); global `~/.agents/skills/` now only `agent-reach`, `microsoft-foundry`. Instruction-referenced skills verified present. Committed/pushed as `fbcdafe`.
- **Test accounts / roles (this pass):** the 4 default test accounts (`admin/system/instructor/coordinator@iti.local`) are auto-seeded only on first bootstrap (empty user store) with default password `1234` (override `TEST_ACCOUNTS_DEFAULT_PASSWORD`); existing accounts never overwritten. Test accounts are not permanent (system admin can delete/create). Any `@iti.local` is treated as a test account (profile-exempt). System admin can edit permissions for built-in roles except `system_admin` (role_definitions override wired into permission resolution).
- **Still required for full production cutover:** restart app and smoke-test real Postgres mode end-to-end (auth/session revocation, mobile token/API, avatar+course-file S3 upload/read, bridged-store writes, cron ingest/backup idempotency with no Form_Responses_1/round-tab overwrite), verify no remaining runtime Loki-only store paths under `DATA_BACKEND=postgres`, then run webpack build in a capable env. Do not scale past one instance until smoke tests pass.

## Current task (2026-12-28) — security hardening + i18n removal

- **Security:** `app/api/mobile/auth/login/route.ts` and `lib/mobileApi.ts`
  now route per-IP rate limiting through `lib/rateLimit` with the
  `TRUST_PROXY` guard (prevents `X-Forwarded-For` spoofing bypass on direct
  deployments). `.env.example` no longer commits `ADMIN_PASSWORD=admin123`
  or test-account passwords (placeholders only).
- **i18n / Arabic removal (English-only):** Deleted `lib/i18n.ts` +
  `lib/i18n.test.ts`, `lib/studentPortalI18n.ts` + `lib/studentPortalI18n.test.ts`.
  `app/layout.tsx` already had `lang="en"` with no I18nProvider. Removed
  `locale`/Arabic from `lib/notifications/templates.ts`, `lib/notifications/dispatch.ts`
  (and both test files), `app/student-portal/student-portal-client.tsx`
  (rewritten English-only, no locale state/dir/lang), and
  `app/student-portal/actions.ts` (no `locale` param, no Arabic messages).
  Removed the now-dead `locale` column reading from
  `app/(dashboard)/interviews/actions.ts` notification chain.
- **Verification:** `npx tsc --noEmit` 0 errors; `npm test` 81 suites /
  711 tests green; `NODE_OPTIONS='--max-old-space-size=4096' npx next build
  --webpack` green; eslint clean on all touched files.
- **Review remediation (merged):** student-portal OTP second factor
  (`lib/studentOtp.ts`) on top of the English-only portal — emailed 6-digit
  code when the registration has an email + SMTP is configured, direct
  session fallback otherwise; async `saveDb` (no blocking sync write);
  pure-JS backup ZIP (`lib/zipStore.ts`) replacing PowerShell Compress-Archive
  in cron; CSP + production HSTS in `next.config.ts`; `AGENTS.md` updated to
  DB-first reality + single-instance constraints.

Working tree changes from this task: modal-portal & `<Dialog>` `busy`/scroll-lock hardening, Interviews Live Preview pagination (`25/50/100/250/500`), full-height vertical column-wall drag-to-resize across every `<table>`, Light Mode parity polish, clickable User Profiles (`/admin/users/[email]`) + bidirectional Dual-Identity profiles/reports (`/admin/users/[email]`, `/students/[id]`, `/profile`), Batches A+B+C first-review remediation, AND Batches 1–4 second full-review remediation:
- **Batch 1:** signed HMAC `profileToken` (`lib/studentProfileToken.ts`) so non-admin staff open student modals/`/students/[token]` without raw phone/National ID PII; `@layer utilities` Light Mode override guards; advisory `DEFAULT_ELIGIBILITY_POLICY` + `warning` return instead of silent Pass override.
- **Batch 2:** phone scrubbing + `profileToken` on grades/dashboard/instructor/coordinator; closed Student Portal mixed legacy+ID phone-only login leak; email-only self-profile student linking for non-admins; normalized phone uniqueness in `admin/users/actions.ts`; removed dead `Push DB → Sheets` UI; Windows rename retry + batched migration/stale pruning in `lib/db.ts`, `lib/users.ts`, `lib/activityLogStore.ts`, `lib/db/migrate.ts`.
- **Batch 3:** shared ref-counted `lib/scrollLock.ts` across Dialog/StudentProfileModal/CommandPalette/MobileNav; `GlobalTableResizer` pathname normalization & width reset; modal `busy`/focus-trap/accessibility hardening; `lib/examAnalytics.ts` excludes ungraded pending-review `submitted` attempts (`gradedAt === ""`); `formatExamStatusLabel` + `computeEffectiveTotal` unified across classroom/round/monitor/student/dashboard.
- **Batch 4:** `proxy.ts` root-only static-asset matcher; `roundName` tab-char validation + `asSheetText` + `invalidateRegistrationHeadersCache`; new `lib/rateLimit.ts` applied to Student Portal login, forgot-password, and reset-password (`randomBytes(32)`, pre-mail cache invalidation, single `RAW` `batchUpdate`); `/api/avatar` upfront `Content-Length` + `formData()` error handling; strict `lib/dates.ts` & trimmed `lib/interviewFilter.ts`; whitespace/control-stripped formula neutralization in CSV/Excel/`asSheetText`/`safeCell` + strict Excel numeric regex; `sheetsWriteQueue` outer-catch `failed` count + resumed-tab cache invalidation; exam kiosk `submittingRef` mutex/retry + server in-flight `Set` + `passMark >= 0`; quiz binding empty-string → `null`; Student Monitor multi-application filtering, unique keys, `admin`/`system_admin` export gate & 5,000-row cap; fixed `minTotal` propagation in `lib/dashboardStats.ts`.

AND v8 full-review remediation (Batches 1–4):
- **Batch 1 (Critical Security & DB Safety):** Upgraded `lib/studentProfileToken.ts` to **AES-256-GCM** authenticated encryption (`pt_<iv>.<tag>.<ct>`) with optional `viewerEmail` (`sub`) binding; closed non-admin raw phone/ID PII oracle on `getStudentCareerAction` & `/students/[id]`; added `throwOnError` strict mode across all Sheets readers used by `lib/db/migrate.ts` & `migrateUsersFromSheetsToDb()` so transient errors never prune LokiJS; re-encrypted `nationalId` on DB sync; hardened `lib/rateLimit.ts` (`TRUST_PROXY === "true"` required for forwarding headers); added staff login per-email throttling + 60s JWT revalidation (`lib/auth.ts`), per-ID Student Portal throttling, and `/verify` IP throttling.
- **Batch 2 (UI, Theme, Modals & Navigation):** Moved `.noise-overlay`/`.hud-ring`/`.hud-brackets`/`.btn-blood`/`.btn-ghost`/`.btn-ghost-dark`/`.glow-focus` into `@layer components` in `app/globals.css`; fixed Light Mode primary `<Button>` text & hover white-on-tint + hover/focus border overrides + `@media print` dark-mode variables; added System Users double-delete UI guard + `globalThis` lock + pre-check cache invalidation; disabled Exam Kiosk Enter-submit + hydration/icon fixes; wrapped `RoundAllocator` async handlers in `try/catch/finally` + busy guards; fixed Data Manager col-0 `<StudentNameButton>` (now actual Name col + `nationalId`), `try/finally`, tab-switch persistence refs, `min-h-[320px]`; `MobileNav` auto-closes at `>= 768px`; deterministic UTC date formatting; hoisted `StaffToggleItem` + Assign Staff dialog `busy` + `glow-focus` + `tabular-nums` + unmount timeout cleanup; Classroom delete fallback round load + Grades `loadError` Retry; Settings `"Recheck status"` fix; Monitor safe fallback `<Link>` + multi-round badges + removed duplicate `<h1>`.
- **Batch 3 (Data Integrity & Logic):** `buildGradeRoundData` accepts `finalizedWeights` + `nationalId`, uses `parseGradeScore` + `computeWeightedTotal`, aligns finalized Pass/Disqualified with `Form_Responses_1`; renamed `DisqualCode` `"total"` → `"minTotal"` with dedicated breakdown bucket + multi-select `universities`/`faculties` in `computeInterviewScoreboard`; `computeEffectiveTotal` returns `null` when both `quiz` and `project` are ungraded; fixed Classroom `"Attendance Day N"` save lookup, `ownIdx` pre-fill, `mobile`/`الهاتف` + `COURSE_ROSTER_SHEET_ID` guards; `updateSheetRow`/`addSheetRow` use `asSheetText`; `allocateToRound` locates `Form_Responses_1` by title & clones headers; `updateRoundStatuses` invalidates caches; `excelExport` sanitizes `preserveAsText`; stopped 5-min negative caching on errors in `quizBankStore`/`interviewScheduleStore`; serialized `saveDb()` + fixed `closeDb()` + `loadJSON` `try/catch`; Finalize revokes staff LAST; `syncQuizGradesAction` scope-filters before matching; slot capacity/booked integer/status guards; `quiz.randomize === false` respected on both start and submit.
- **Batch 4 (PII Scrubbing & Hygiene):** Scrubbed `finalizedBy` (Grades), `createdBy`/`instructors` (Interviews & Profile), `actor` (Instructor/Coordinator feeds), `issuedBy` (Student certificates); blocked shared-phone mismatched ID bleed (`studentPortalData.ts`) and blank-phone ID-only bypass (`studentAuth.ts`); generic `/profile` conflict message; added `try/finally`/busy guards across Courses, AssignmentManager, GradesClient, ProfileClient, ScheduleClient, StudentProfileClient; raised `CommandPalette` to `z-[80]` with dialog/focus guards; added `AbortController` to `GlobalSearch`; lazy-mounted `StudentProfileModal` with sequence/focus guards; switched managed tables + `GlobalTableResizer` to `minWidth: "100%"`, `md:sticky` on Users Role/Actions, filtered `MutationObserver`; theme-aware `RegistrationTrends` + empty states on `AdminAnalytics`.

Verified `npm test`: **72 suites / 632 tests green**, `npx tsc --noEmit`: **0 errors**, `npm run lint`: **0 errors / 0 warnings** (`next build` skipped while `next dev` runs on `:3000`). Historical git blob purge (`0136c9ea:data/iti.db.json`) remains deferred pending explicit user confirmation. `data/` and `data/iti.db.json` remain untracked and gitignored.

**Follow-up (2026-12-20):** corrupt DB files are now renamed to `<path>.corrupt-<timestamp>` instead of being silently overwritten (with regression test), `admin` access was restored alongside `system_admin` for classroom structure/settings/flags/disqualify/staff mutations per product decision (scoped instructors still excluded), the Student Monitor Excel export keeps legitimate `0` grades, and courses can now be switched between "Interview required" and "Auto-accept" from the Courses directory (auto-accept = empty Interview treated as Approved at allocation; explicit Reject/Waitlist still blocks; unconfigured courses keep the interview gate). Re-verified: 72 suites / 636 tests, tsc 0 errors, eslint clean, build green.

**Also (2026-12-20):** the Edit User modal's Save button no longer silently disables on an invalid profile — it stays clickable and reports the exact missing/invalid field, with hints on empty required fields after a failed attempt. Saves and reorders no longer rewrite the Avatar column (owned by `/api/avatar`), which could erase a freshly uploaded photo.

**Activity Logs (2026-12-21):** new `/admin/logs` page (admin/system_admin) over the ActivityLog feed with action/date/text filters, plus auditing for sign-ins, sign-outs, failed sign-ins (real accounts only) and downloads (entity reports PDF/CSV, Excel exports, data-manager CSV). Verified: 72 suites / 642 tests, tsc 0 errors, eslint clean.

**Sidebar scroll persistence (2026-12-24):** desktop sidebar and mobile drawer nav restore their last scroll position after navigation (`localStorage` `iti:sidebar-scroll` / `iti:mobile-nav-scroll`); `DashboardShell` is per-page so the sidebar remounts and previously reset to top.

**Independent review of v10 batch (2026-12-24):** re-verified 72 suites / 647 tests, `tsc` 0 errors, lint clean; the paused session's `profile/actions.ts` merge accident and missing `asSheetText` imports are resolved in-tree. Open follow-ups: `lib/db.ts` corrupt backup only on `SyntaxError`; unbounded XLSX row numbers in `lib/xlsxReader.ts`; deterministic certificate IDs; build currently blocked by ~0.03GB free on C: (`ENOSPC`).

**Fixes applied (2026-12-24):** `lib/db.ts` now preserves the DB file on any load failure (transient I/O still rethrows) with explicit Loki shape validation + wrong-shape regression test; `lib/xlsxReader.ts` caps row indices at 100,000 before allocation + crafted-row regression test. Verified: 72 suites / 649 tests, `tsc` 0 errors, eslint clean.

**DB-primary flip (2026-12-24):** LokiJS DB is now the live source of truth (DB-first reads/writes incl. registration + round rows, `course_configs` collection; users/auth DB-first); Google Sheets is the backup — Settings DB Sync buttons (Push/Pull/Full Sync/Migration) are all functional again and the 2 AM cron pushes DB→Sheets. See CHANGELOG entry "DB-primary flip" for the file list. Verified: 72 suites / 649 tests, `tsc` 0 errors, eslint clean, webpack build green.

**Code review fixes (2026-12-24):** push now writes canonical SystemUsers headers (new `SYSTEM_USERS_HEADERS`), overwrites known zero-row rounds/registration instead of skipping (stale backup rows are cleared), keeps ActivityLog newest-first order, maps DB users' `rowIndex` in `dbUserToSystemUser`, falls back to the DB quiz bank when the Sheets read fails, and removes dead `loadDb()`.

**Manual end-to-end smoke (2026-12-24, dev server `next dev` on :3000):** unauthenticated `/` redirected to `/login?callbackUrl=%2F`; login as `admin@iti.local` (admin) landed on `/admin` and login as `system@iti.local` (system_admin) landed on `/admin` (role homes confirmed). DB-first reads confirmed: dashboard showed "INTERVIEW VERDICTS · 1583 APPLICANTS" (matches DB `applicants` count 1583 populated via populate-through) and `/interviews` loaded registration data (courses/university filters + applicant table). `/classroom` loaded cleanly ("No active rounds" — DB has no round tabs/enrollments, so no round-tab rows to render). DB Sync panel (`/db-sync`, system_admin-only) showed all 4 buttons (Push DB→Sheets, Pull Sheets→DB, Run Full Sync Job, One-time Sheets→DB Migration); Push and Pull each raised a native confirm dialog (Pull dismissed). Push DB→Sheets executed against real Sheets and completed with "Push DB → Sheets completed (1623 records backed up)." Browser console: only favicon 404s; server logs: no app errors (only pre-existing CSS `has-text` warning). Temporary local system@iti.local password reset used for login was restored after the test; no tracked files changed.

**Live Board + manual task manager (2026-12-24):** new admin `/admin/live-board` tab (ongoing non-finalized rounds as cards with course/time/hall/instructors/coordinators; system-user cards with avatar/name/role/assigned rounds+time+hall/manual tasks+time/status and student-enrollment badges matched by email/phone/nationalId). Manual tasks are DB-first (`manual_tasks`) with Sheets backup tab `ManualTasks`, admin create/assign/status/delete actions. Round settings gained `scheduleTime`/`hall` (editable in Classroom Round Settings) for live-board display. Sidebar Command nav includes Live Board. Live Board has Print report + Export CSV and URL-persisted tab (`?tab=`). Verified: `npm test` 72/650 green, `npx tsc --noEmit` clean, eslint clean on touched files.

**Announcements + Chat (2026-12-25):** `/announcements` (admin/system_admin create/archive, everyone/role/person targeting, read tracking) is DB-primary + Sheets-backed. `/chat` (role/course/round/task/DM/custom groups, server-side membership, derived auto-hide when finalized/unassigned, system_admin archive+JSON export, no hard deletes) is DB-primary and intentionally **NOT** Sheets-backed. Sidebar unread badges via `/api/unread-counts`; SSE events `announcement:new/update` and `chat:message`. Verified: `npm test` 72/650 green, `npx tsc --noEmit` clean, eslint clean on touched files, `NODE_OPTIONS='--max-old-space-size=4096' npx next build --webpack` green.

**UI micro-interactions (2026-12-24):** added shared motion primitives — Button status morph (progress/success/error, used by DB Sync), tap-pill glide on admin/operations/quiz tabs, origin-aware menus (header account + entity report), search expand (header global search), skeleton reveal (TableSkeleton), velocity tilt on MotionCard/StatCards, toggle-squash on ThemeToggle, Magnetic wrapper + Button `magnetic` opt-in. `npx tsc --noEmit` clean; `npm test` 72/649 green; eslint clean on touched files. Visual smoke was limited because the browser snapshot tool hit frame errors against the running dev server, but the dev server was up and changes compile-clean.

**Chat UI (2026-12-25, uncommitted):** sender avatars in messages; channel title opens details/members popup (shows last-read/seen per member); custom groups (admin/system_admin) can add/remove member emails and role-access from popup; WhatsApp-style read ticks on own messages; popup max-h/scroll fix (✓ sent / gray ✓✓ partial / blue ✓✓ read-all, based on ChatReads timestamps). DB Sync page gained system_admin-only "Download DB backup (JSON)"; cron sync also writes local JSON snapshot backup under data/backups (includes chat; keeps last 14 snapshots; optional off-host POST via DB_BACKUP_WEBHOOK_URL). Avatar uploads/removals now logged to Activity Log (`avatar-change`); custom groups can be archived/deleted by admin/system_admin (history kept). Added broad activity logging (`system-change`) across key mutations: data manager CRUD/bulk, course profile/resources, announcements create/archive, db sync push, profile save, admin user save, manual task create, chat group create/archive. Added `lib/chat.test.ts`. Verified: `npx tsc --noEmit` clean, eslint clean (touched), `npm test` 73/658 green.

**Review fixes (2026-12-25):** mark-read actions verify access/visibility; DM start validates target + rate-limited; chat channel ensure skips no-op DB saves and reuses access context; unread-counts 401 browser HTML view. Verified: tsc clean, eslint clean (touched), npm test 72/650 green.

**Follow-up (2026-12-25):** Hide-test-accounts persists via `?hideTest=1` on `/admin/users` and Live Board People tab; avatar reset-then-save no longer restores stale photo; Live Board profile links encode dots + `prefetch={false}`. Verified: tsc clean, eslint clean (touched), `npm test` 72/650 green.

**Admin users / guide / avatar fix (2026-12-25):** `/admin/users` now has search/role filter + "Hide test accounts" toggle + "Users Report" (PDF/CSV via EntityReportMenu, respects filters) and disables drag-reorder while filtered/sorted. Fixed profile-photo-save bug when editing another user from Users page: `updateUserAction` preserves latest avatar token (avatar is owned by `/api/avatar`) instead of overwriting with stale value; `/api/avatar` now returns `token`; avatar writes revalidate `/admin/users`, `/profile`, `/admin/live-board`, `users` tag. System Guide (`/guide`) fully refreshed for DB-primary + Live Board + Announcements/Chat + Activity Logs + Users report/current workflow wording. Verified: `npm test` 72/650 green, `npx tsc --noEmit` clean, eslint clean on touched files, `NODE_OPTIONS='--max-old-space-size=4096' npx next build --webpack` green (Next 16.3.5 webpack; existing CSS `has-text` warning only).

**Follow-up risk fixes (2026-12-24):** wired previously-unwired modules into real flows (quizCategoryPlanner/quizImport/quizGradeSync/noShowStatus/appeal/ambassadorEmails). WhatsApp dispatch supports explicit provider modes (meta/twilio/webhook/dry-run). Data-manager view toggle got pill-glide+reduced-motion. Tests/tsc/eslint green (
pm test 72/649,
px tsc --noEmit clean). Historical git blob purge (0136c9ea:data/iti.db.json) intentionally NOT executed (needs explicit confirmation; history rewrite/force-push).

**v10 Full Review Remediation — Batches 1–4 COMPLETE (2026-12-24):**
- **Batch 1 (Exam Kiosk, Quiz Editor & Notifications):** Moved applicant exam taking/submission to isolated public route `app/exam-kiosk/page.tsx` (`proxy.ts` `PUBLIC_PATHS`), authenticated solely by signed `examToken` (with optional `randomize?: boolean` pinned in token); wired `selectQuestions` + `computeQuestionMarks` on both start and submit plus payload caps and leave-only debounced screen-change tracking (1 event per tab switch); added course `<datalist>` + isolated kiosk launch card; fixed `QuestionsTab.removeOption`, bound-course bank warnings, `SectionsTab`/`DefinitionTab` re-sync keys + `try/catch`; stopped false `Waitlist`/`Scheduled` notifications and added `SMTP_EMAIL`/`SMTP_PASSWORD` fallback in `lib/notifications/dispatch.ts`.
- **Batch 2 (Security, SystemUsers Write Safety & RBAC):** Added `findLiveSystemUserRow` / `getLiveSystemUsers` (`lib/users.ts`) before row writes across `forgot-password`, `reset-password`, `profile` (+ 10/15m password change throttle), `classroom` (`toggleStaffForRound`), and `avatars`; added `TRUST_PROXY_HEADER` + `effectiveIpLimit` (`lib/rateLimit.ts`) and `(ip, email)` + IP spray throttling in `lib/auth.ts`; required `parsed.sub` match whenever `expectedViewerEmail` is supplied (`lib/studentProfileToken.ts` + always bind in `student/actions.ts`); switched remaining writes to `RAW`/`asSheetText`, skipped header row 0 in `findIndex` lookups, stopped negative-caching `courseConfigStore` errors, fixed escaped `''` in `parseTabTitle`, rejected formula-prefixed round names; scrubbed PII from `studentReportsStore` and `AdminAnalytics` props; normalized `SystemUsers` tab matching in `data-manager/tab-loader.tsx`; narrowed non-self `/api/avatar` and `/db-sync` to `system_admin`.
- **Batch 3 (Data Integrity, Parsers & Sync):** Added `globalThis` per-round allocation lock, cache invalidation, dedup, and sync `batchUpdate` (<=100 rows) in `allocateToRoundAction`; invalidated caches pre-read in kick/disqualify/finalize; tightened `day ` header matching (`startsWith("day ")`); projected SSE payload in `syncStudentRowAction`; keyed finalize `Total` writes by `rowNumber` and expanded `sortRange` width; passed `courseId` in `importQuizQuestionsAction`; fixed `quizBankImport` raw A–D slot mapping & integer validation; hardened `xlsxReader` (`<rPh>`, `<t/>`, empty cells > `MAX_COLS`, `<row r="N">` gaps); rethrew transient DB I/O errors & preserved corrupt files on `SyntaxError` (`lib/db.ts`); CRLF `envSettings`, blank-side `quizScore`, leading-zero decimal `dataManagerFilter`, XML 1.0 control-char stripping `excelExport`, `courseQuiz` weight/count/dup validation (keeping `questionCount: 0` valid), cross-job `paceMs` (`sheetsWriteQueue`), portal certificates/weights/date sorting (`studentPortalData`), case-insensitive `studentReports` grouping, loop min/max (`dataManagerAnalyze`), UUID suffix on slot IDs (`interviewScheduleStore`).
- **Batch 4 (UI, Accessibility & Hygiene):** Passed `courseOptions` to `QuizListClient`, cleared file inputs, deduplicated quiz `<h1>`/CTAs, added ARIA `tablist`/`tab`/`aria-selected` in `QuizEditorClient`, and added `try/catch` + busy guards across quiz, allocator, courses, course profile, schedule (`80% capacity` copy), monitor, data manager (`useTransition` import order), and student profile modal; added Light Mode `[data-scrim]` & `:focus-visible` button rings (`globals.css` + `mobile-nav.tsx`); used `getComputedStyle(table).direction === "rtl"` in table resizers; fixed `GlobalSearch` spinner flicker, `EntityReportMenu` `z-[80]`, `<MotionConfig reducedMotion="user">` (`theme-provider.tsx`), `sr-only` focus-ring file inputs, `StudentPortalClient` locale persistence / distinct `loadError` / logout guard, `minTotal` bar segment in `DisqualificationBreakdown`, sanitized `Content-Disposition` filename in `/api/course-files/[token]`, and `try/catch` on `/api/course-files` `DELETE`.
- **Verification (2026-12-24):** `npm test`: **72 suites / 647 tests green**, `npx tsc --noEmit`: **0 errors**, `eslint`: **0 errors, 0 warnings** (`next build` skipped while `next dev` runs on `:3000`). Historical git blob purge (`0136c9ea:data/iti.db.json`) remains deferred pending explicit user confirmation.

## ✅ Fully working (verified by tests / build passes)

### Auth, roles, routing
- Credentials login (bcrypt), JWT sessions, password reset via SMTP + reset tokens.
- Role homes + route gating via `proxy.ts` + server-side re-checks.
- Test accounts (`@iti.local`) bypass profile requirements.
- Student portal auth (separate HMAC httpOnly cookie, National ID + phone
  verification against existing registration).

**Tests:** 83 vitest suites, 719 tests green (2026-12-28, `npm test`).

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







## 2026-12-25 review/fix pass (Codex)
- Fixed proxy auth behavior: unauthenticated/revoked /api/* requests now return 401 JSON (403 for restricted instructor/coordinator API paths) instead of redirect-to-login HTML; page redirects unchanged.
- Removed duplicate chat delivery-mark write in chat page (store already marks delivered).
- Hardened cron backup response/webhook: returns basename only (not absolute path) and webhook fetch has 15s timeout.
- Gated admin settings dev-server restart in production unless ALLOW_SETTINGS_RESTART=true.
- Added audit logging for certificate issue/revoke and admin user reorder.
- Updated AGENTS home-route docs to match code (/instructor).
- Validation: npm run lint, npx tsc --noEmit, npm test (75 files, 665 tests) passing.

- Follow-up: new certificate IDs are random/non-guessable (existing certs unchanged); fixed certificate action logging type error.

- CRITICAL: syncAllFromDbToSheets() no longer overwrites Form_Responses_1 or round tabs (Sheets-source). Prevents deleting new form submissions during DB->Sheets backup/cron.

- Hardened: classroom syncStudentRowAction stale-row identity guard (phone/name) added; student portal requires both National ID+phone by default (STUDENT_PORTAL_ALLOW_LEGACY=true for legacy); exam tokens encrypted (AES-256-GCM, legacy decrypt fallback) to prevent readable PII in links; cron backs up uploads/ zip + scripts/restore-db-backup.mjs added.

- Follow-up: setTaskIntegrityFlagAction now also enforces stale-row identity guard (phone/name) before row update.

- Follow-up: updateInterviewStatusAction has stale-row identity guard (phone/name) and client passes expected identity.

- Follow-up (2026-12-25): allocateToRoundAction and bulkUpdateInterviewStatusAction accept optional expected phone/name identity; server skips stale-mismatched rows before write/enqueue (backward compatible). Lint/tsc/tests green (75 files, 665 tests).

- Follow-up (2026-12-25): added lib/rowIdentity.ts (+tests) as canonical stale-row identity guard helper; interviews actions now use it (behavior unchanged). 76 files / 669 tests green.

- Follow-up (2026-12-25): classroom actions use rowIdentity helper for stale-row guards (no behavior change). Lint/tsc/tests green.

- Follow-up (2026-12-25): added scripts/restore-uploads-backup.mjs for uploads zip restore (DB restore script already existed).

- Follow-up (2026-12-25): added CI workflow (lint/tsc/test), documented EXAM_TOKEN_SECRET/STUDENT_SESSION_SECRET in .env.example, and redacted sensitive user auth/reset fields from off-host DB backup webhook payload by default (DB_BACKUP_WEBHOOK_INCLUDE_SECRETS=true to opt in for trusted restore targets). Local backup remains full for restore.

- Follow-up (2026-12-25): new exam tokens are opaque v2 (attemptId+deadline+nonce only; no PII/question IDs). Runtime stored server-side in DB (exam_runtimes). V1 encrypted tokens still verify for compatibility. Kiosk/submit load runtime when token is v2. 76 files / 670 tests green.

- Follow-up (2026-12-25): added audit log for exam attempt start (no PII) and extended routePolicy tests for public/non-public route coverage.

- Follow-up (2026-12-25): added audit logs for interview status update/create/delete assignment/sync-quiz-grades/sync-interview-status actions (no PII).

- Follow-up (2026-12-25): added audit logs for classroom delete-round and disqualify actions (no PII).

- Follow-up (2026-12-25): added audit logs for classroom generate-structure and staff assignment toggle actions (no PII beyond staff email already in system context).

- Follow-up (2026-12-25): added docs/backup-restore-runbook.md (restore steps, webhook redaction note, drill checklist).

- Follow-up (2026-12-25): added lib/apiAuthGuards.test.ts (notifications/queue-summary API 401 auth guard regression tests).

- Follow-up (2026-12-25): expanded lib/apiAuthGuards.test.ts to cover sheets-jobs and unread-counts unauthenticated 401 guards.

- Follow-up (2026-12-25): expanded lib/apiAuthGuards.test.ts with search/stream unauthenticated 401 guard tests.

- Follow-up (2026-12-25): added cron sync unauthorized guard test in lib/apiAuthGuards.test.ts.
- Follow-up (2026-12-25): expanded lib/apiAuthGuards.test.ts API role-matrix regression coverage (avatar POST self/other + avatar token GET, course-files POST/DELETE role guards, course-files token GET unauth/forbidden). Lint/tsc/tests green (77 files, 689 tests).
- Follow-up (2026-12-25): added audit logs for quiz admin mutations (save/archive question, save sections, save/archive variant, save course binding, import questions) in app/(dashboard)/quizzes/actions.ts. Lint/tsc/tests green.
- Follow-up (2026-12-25): added audit logs for DB sync mutations (push DB->Sheets, pull Sheets->DB, run sync job, migrate Sheets->DB) in app/(dashboard)/db-sync/actions.ts. Lint/tsc/tests green.
- Follow-up (2026-12-25): added audit logs for interview slot booked-count updates (schedule-actions) and course mutations (add/remove resource, interview-required toggle, assessment-mode toggle). Lint/tsc/tests green.
- Follow-up (2026-12-25): grades finalize now resolves live SystemUsers sheet rows by email before revoking staff access (stale-row guard). Lint/tsc/tests green.
- Follow-up (2026-12-25): fixed remaining review risks in code: student-portal consent write now re-verifies identity before writing (stale-row guard+fresh scan fallback); added optional DB backup encryption-at-rest (DB_BACKUP_ENCRYPTION_KEY AES-256-GCM envelope) + restore/drill decryption support + drill script; upgraded next 16.5.3 + eslint-config-next 16.5.3 and nodemailer 11.3.0, ran npm audit fix; added action role-guard regression tests and final mutation-audit logs (classroom column/settings/integrity/project-sync, announcement archive). No .env/data secrets found in git history. Local backup drill script executed OK. Lint/tsc/tests/build green.
- Follow-up (2026-12-25): npm prod audit clean (`npm audit --omit=dev` = 0) via next-auth nodemailer override; encrypted backup drill verified locally. Dev-only audit residuals remain (localtunnel/vitest-tinypool) with no production path. No .env/DB secrets found in git history; secret rotation/history purge not performed (no evidence of leak; requires env-owner action).
- Follow-up (2026-12-27): added review items 1/5/6/7/8 — structured course outcomes+modules (lessons deferred), structured audit metadata (MetadataJSON, redacted) + notification delivery logs (recipients masked, shown on /admin/logs), per-tab sync bookkeeping (`sync_tab_state`, shown on DB Sync), exam appeals (file by staff; reviewer chooses reject/void/retake/grade_override on the spot; `ExamAppeals` Sheets backup + Data Manager system tab), soft-delete/archives (manual tasks, interview assignments, slots via status=archived, course configs via DeletedAt col H; users/round tabs excluded by design). Lint/tsc/tests/build green (81 files, 710 tests).

- Follow-up (2026-12-27, Codex): started dynamic staff access/admission/site-settings/reporting/mobile-API slice (uncommitted working tree on top of 9777d48). Added additive permission model (lib/permissions.ts + tests) and DB role definitions (lib/roleStore.ts,
ole_definitions collection) with system-admin /admin/roles UI/actions to create roles and assign custom role to staff (snapshot stored on user as CustomRoleCode/CustomPermissionsJSON, SystemUsers A:O). Session/JWT now carries resolved permissions/customRoleCode; permission-aware gates added for announcements, course config actions, exam appeals decision, and manual live-board task updates.
- Admission: per-course AdmissionSettings (Courses.AdmissionJSON col I, DB+Sheets+migration) + system-admin site settings singleton (SiteSettings tab, site_settings DB collection, settings page/action). Interview eligibility now uses per-course/site-default advisory policy (university/faculty/year/age allowlists) — advisory only, no Google-Form ingestion block, no duplicate-NID blocking.
- Reports: /reports now allows permitted scoped viewers (view_reports / export_reports_scoped) with non-admin data scoped to assigned rounds; exports gated and download audit carries structured metadata (row count/sheet). Proxy allows /api/mobile and routes /reports through page-level guard.
- Mobile API (staff-only, bearer tokens hashed in DB mobile_tokens, revocable/expiring, rate-limited, standard JSON envelope): POST /api/mobile/auth/login, POST /api/mobile/auth/logout, GET /api/mobile/me, GET /api/mobile/rounds, GET /api/mobile/announcements. No student endpoints, no attendance/device binding.
- Validation (this slice):
pm run lint,
px tsc --noEmit,
pm test (83 files, 719 tests) PASS.
ext build --webpack NOT run because multiple node processes were active / dev server may hold .next/.
- Remaining/risks: build not run; mobile API is minimal (no tasks endpoint/no token management UI/no refresh flow); some admin-only page gates still role-based rather than permission-based (by design for system-admin-only areas); pre-existing dirty files preserved (.ai-sync/ACTIVE_STATE.md, .ai-sync/CHANGELOG.md, app/(dashboard)/interviews/assignment-manager.tsx).

- Follow-up (2026-12-28, Codex): fixed residual risks from scan. Mobile token lastUsedAt is in-memory-updated and disk-persisted on a 15-min throttled fire-and-forget save (no per-request blocking). Shared rate limiter (lib/rateLimit.ts) now best-effort persists counters to LokiJS ate_limits (restart-survivable within single-instance model; still single-process by design). JWT revalidation interval reduced to 30s (permission/role propagation) while mobile API remains DB-read-per-request. Sidebar is permission-aware for tagged items (Reports/decide_appeals exam link) with safe role fallback before session loads. Cron backup redaction + role cache invalidation fixes committed as 3a2aac5. Validation: lint/tsc/tests/build-webpack green.

- Follow-up (2026-12-29, Codex): addressed remaining review items. Sidebar permission fallback now waits for authenticated+array permissions (no empty-array false-positive). Rate limiter eagerly loads persisted LokiJS counters and exposes ensureRateLimitLoaded() for async sensitive routes (mobile login/API await it); flush interval 10s. Added mobile staff endpoints: GET /api/mobile/tokens, POST /api/mobile/auth/revoke, GET /api/mobile/tasks (scoped). Added mobile auth-guard tests + .env.example TRUST_PROXY notes. Remaining true constraints: single-instance LokiJS/SSE/uploads by architecture; direct-IP rate limiting depends on TRUST_PROXY config when behind proxy; JWT web permission propagation is 30s window by cookie-session design.

- Follow-up (2026-12-29, Codex): ensured Google Form intake stays synced with DB. Added syncSheetsSourceToDb() (pulls only Sheets-source Form_Responses_1 + round tabs into DB; never overwrites DB-primary collections). Cron now pulls Sheets-source intake then pushes DB->Sheets backup; db-sync "Run sync job" does the same. Push still never overwrites Form_Responses_1/round tabs.
