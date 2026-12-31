# CHANGELOG.md — recent major changes

> Protocol: every agent appends its task's changes here (newest first) with a
> one-line file list. Keep it factual; link the section of
> `.ai-sync/ARCHITECTURE.md` if the change alters architecture.

## 2026-12-30 — Navigation performance optimization
- Added `app/(dashboard)/loading.tsx` route skeleton so clicks give immediate feedback while destination Server Components load.
- Moved persistent shell (backdrop + `<Sidebar>` + `<Header>`) into `app/(dashboard)/layout.tsx` using `components/layout/dashboard-title-context.tsx` (`DashboardTitleProvider`, `DashboardTitleSync`, `useDashboardTitle`) and made `Header`'s `title` prop optional; `DashboardShell` keeps its props API so zero pages needed changes.
- Removed unconditional `[pathname]` refetches in `components/layout/sidebar.tsx` and `components/layout/notifications-bell.tsx` (now refresh only on mount/focus/45s poll or when leaving `/chat`, `/announcements`, or `/notifications`).
- Added `getCachedSession()` (React `cache()`) in `lib/session.ts`; changed `lib/auth.ts` JWT revalidation to `REVALIDATE_MS = 15_000` with single-user `getSystemUserFromDb()` lookup before full-list fallback; changed `lib/roleStore.ts` `getRoleDefinition()` to keyed `getDocument()`.
- Optimized `getUnreadChatCount()` in `lib/chatStore.ts` to skip `ensureDerivedChannels()` and lazily build channel context only for non-admin course/round checks.
- Added SQL-filtered `listEnrollmentsForRound()` in `lib/server/db/documentStore.ts` and wired it into `lib/db.ts` (`getDbRound`, `saveDbRound`, `deleteDbRound`); made `getMainSheetTabs()` DB-first with deduplicated, generation-guarded background Sheets refresh in `lib/googleSheets.ts`, exporting `getMainSheetTabsDirect()` for `lib/db/migrate.ts`.
- Files: `app/(dashboard)/loading.tsx`, `app/(dashboard)/layout.tsx`, `components/layout/dashboard-title-context.tsx`, `components/layout/dashboard-shell.tsx`, `components/layout/header.tsx`, `components/layout/sidebar.tsx`, `components/layout/notifications-bell.tsx`, `lib/session.ts`, `lib/auth.ts`, `lib/roleStore.ts`, `lib/chatStore.ts`, `lib/server/db/documentStore.ts`, `lib/db.ts`, `lib/googleSheets.ts`, `lib/db/migrate.ts`, `.ai-sync/ACTIVE_STATE.md`, `.ai-sync/CHANGELOG.md`.
- Validation: `npx tsc --noEmit` 0 errors; ESLint on all touched files `--max-warnings=0` clean; `npx vitest run --maxWorkers=2` **87/87 files, 732/732 tests passed**.

## 2026-12-30 — Full-system review remediation (Batches 1–4)
- **Batch 1 (Auth, RBAC, Mobile API & Security):** Returned `sessionVersion` in `lib/auth.ts` `authorize()`; exported `revokeAllMobileTokensForUser()` in `lib/mobileTokens.ts` and called it on password reset/change, admin security updates, and user deletion; added per-email & ip-email rate limits + `login-failed` auditing in `app/api/mobile/auth/login/route.ts` and passed `ip` to `rateLimit` in `lib/mobileApi.ts`; restricted `db-sync` & `admin/roles` to `system_admin`, updated backup export for PG + 9 missing collections + secret redaction; locked built-in role permissions and invalidated user cache in `lib/roleStore.ts` + stopped `sessionPermissions` widening in `lib/permissions.ts`; passed `assignedRounds` to `sendChatMessage` and restricted DM archive/delete to `system_admin` or DM member; stripped private IDs from `/api/stream` events and capped SSE lifetime at 5 min; scoped `fileExamAppealAction` for instructors; updated `lib/studentAuth.ts` to prefer latest non-empty email and hardened `app/student-portal/actions.ts` OTP flow (normalized phone key, expired sweep, 60s resend cooldown, per-identity limit, async rate limits); hid SMTP errors in `app/forgot-password/actions.ts`.
- **Batch 2 (Postgres, Sync & Data Integrity):** Replaced raw `0x00` bytes in `lib/db.ts` and changed `enrollmentId` to `${encodeURIComponent(round)}::${rowNumber}` with legacy read compatibility; fixed inverted spreads in `saveDbRegistration`, `saveDbRound`, and `lib/db/migrate.ts` (`finalized_rounds`); added `pgDocumentsEnabled()` branches to the 7 Loki-only helpers in `lib/db.ts`; updated `scripts/import-loki-to-pg.ts` (sanitized keys, Drizzle `mobile_tokens` & `course_profiles`); fixed `activity_log` pull key & added `skipped?: string` to `MigrationSummary`; made `logActivity` DB-first preserving `metadata.course`; updated `grades/actions.ts` `finalizeCourseSync` to revoke staff in DB first and `unfinalizeCourseSync` to invalidate `Form_Responses_1` before reading; bypassed in-process TTL caches when `pgDocumentsEnabled()` across 13 stores; replaced `process.pid` with `randomUUID()` in `lib/emitter.ts`; made `admin/live-board/page.tsx` PG-aware with header-indexed `cells[]`; added PG populate-through in `lib/announcementStore.ts`; added live row lookup in `lib/finalizedRounds.ts`; enabled expired `running` lease reclaim in `lib/server/syncJobStore.ts`; added `sheetFieldIndices` in `lib/dbReconcile.ts` (`[0, 6, 2]` for `SystemUsers`), checked `payload.success !== false`, and added 9 missing collections in `app/api/cron/sync/route.ts`; removed `updatedAt` from `ensureDerivedChannels` diff; pruned stale `quiz_sections` and mirrored LokiJS in `lib/quizBankStore.ts`; moved `getSettingsSpreadsheetId()` inside post-DB `try/catch` in `lib/interviewAssignments.ts` and `classroom/actions.ts`; made Redis rate limiting atomic via Lua in `lib/rateLimit.ts`; wrapped PG read-modify-writes in transactions in `lib/courseProfileStore.ts`; returned `jobId` for >100 allocations and wrote/notified `normalizedStatus` in `app/(dashboard)/interviews/actions.ts`; verified v2 token nonce in `interviews/exam/actions.ts`; invalidated tab caches in `lib/googleSheets.ts` `allocateToRound`.
- **Batch 3 (UI, Hydration, Accessibility & Routing):** Wrapped `/notifications` in `DashboardShell`; migrated `chat-client.tsx` inline modals to `<Dialog>`; replaced raw `toLocaleString()` with deterministic UTC formatting in `chat-client.tsx`, `announcements-client.tsx`, `notifications-client.tsx`, `notifications-bell.tsx`; fixed `student-portal-client.tsx` OTP step visibility, Back/Resend buttons, and `loggingOut` cleanup; gated `EntityReportMenu` on `canExport` in `reports-client.tsx` and on `open` before `createPortal`; added `decide_appeals` exemption for `/interviews/exam` in `proxy.ts`; fixed SSR visibility in `motion-card.tsx` and `initial={false}` on `admin-cockpit-tabs.tsx`; added permission filtering in `mobile-nav.tsx` & `command-palette.tsx` and focus traps in `mobile-nav.tsx` & `student-profile-modal.tsx`; added optimistic read decrement & `role="menuitem"` in `notifications-bell.tsx`; un-nested buttons from `<Link>` in `courses-client.tsx`; replaced `MultiFilterDropdown` clipped backdrop in `round-allocator.tsx`; locked `roles-client.tsx` built-in roles, reset forms, cleared drafts, confirmed deletes; tightened `count-up.tsx` numeric check; aligned DB-primary copy in `settings-client.tsx` and `db-sync/page.tsx`.
- **Batch 4 (Hygiene, Control Bytes & Tests):** Cleaned stray `0x00`/`0x07`/`0x0B` bytes in `.ai-sync/ACTIVE_STATE.md` (3), `.ai-sync/ARCHITECTURE.md` (1), `.ai-sync/CHANGELOG.md` (12); added `SETTINGS_SPREADSHEET_ID=` to `.env.example` & `README.md`; set `package.json` `build` to `next build --webpack`; deleted unused `components/ui/velocity-tilt.tsx`; fixed `isolate`, `type="button"`, `aria-label`, `animate-pulse` theme token, and stale copy nits across `quiz-editor-client.tsx`, `excel-export-button.tsx`, `live-board-client.tsx`, `announcements-client.tsx`, `chat-client.tsx`, `users-client.tsx`, `table-skeleton.tsx`, `notifications-client.tsx`, `profile/page.tsx`; added/updated regression tests in `lib/permissions.test.ts`, `lib/dbReconcile.test.ts`, `lib/db.test.ts`, `lib/server/syncJobStore.test.ts`, `lib/mobileTokens.test.ts`, `lib/studentAuth.test.ts`.
- **Validation:** `npx tsc --noEmit` 0 errors; `npx vitest run --maxWorkers=2` **87/87 files, 732/732 tests passed**; `npx eslint . --max-warnings=0` 0 errors, 0 warnings.

## 2026-12-30 — Fix blocked client hydration in dev (CSP) + Header & Live Board resilience
- **Dev CSP fix:** `next.config.ts` now allows `'unsafe-eval'` in `script-src` and `ws: wss:` in `connect-src` when `NODE_ENV !== "production"` (required by Next.js/React dev runtime & HMR); production CSP stays strict (no `'unsafe-eval'`). Previously commit `f068bbda` blocked hydration in `next dev`, leaving React buttons dead and `<Header>` invisible.
- **Header visibility:** `components/layout/header.tsx` replaced `<motion.header initial={{ opacity: 0 }}>` with plain `<header>` so the top bar never stays hidden before hydration (dropdown animation preserved).
- **Live Board responsiveness:** `app/(dashboard)/admin/live-board/live-board-client.tsx` switched `tab` and `hideTestPeople` from `router.replace` round-trips to local `useState` synced via `window.history.replaceState`, attached the CSV download `<a>` to `document.body` with delayed `revokeObjectURL`, and wrapped task mutation handlers in `try/catch`.
- **Validation:** `npm test` (85 files / 726 tests), `npx tsc --noEmit`, and `npx eslint` on touched files.
- Files: `next.config.ts`, `components/layout/header.tsx`, `app/(dashboard)/admin/live-board/live-board-client.tsx`, `.ai-sync/ACTIVE_STATE.md`, `.ai-sync/CHANGELOG.md`.

## 2026-12-31 — Docs stale-reference fixes
- `README.md`: DB backend now described as env-gated (`DATA_BACKEND=lokijs|postgres`, Drizzle/Redis/S3, `docker-compose.dev.yml`); added `DATA_BACKEND`/`DATABASE_URL`/`REDIS_URL`/`S3_*` env rows.
- `.ai-sync/ARCHITECTURE.md`: Database table no longer claims “No SQL/ORM” (env-gated LokiJS/Postgres); uploads/local-infra notes corrected (S3-compatible, `adobe/s3mock`); SystemUsers row notes `@iti.local` test accounts (seeded first bootstrap, password `1234`) and editable built-in role permissions except `system_admin`.
- `.ai-sync/ACTIVE_STATE.md`: “immutable built-in roles” (2026-12-30) marked superseded; skill-prune entry updated to committed/pushed `fbcdafe`. Also restored `.ai-sync/` after it was found moved to `.agents/.ai-sync/`.
- `SYSTEM_FEATURES_REPORT.md`: `/interviews/schedule` capacity/booking wording replaced with auto people-count (no manual capacity).
- `docs/db-migration-plan.md` + `docs/spec-implementation-plan.md`: status headers annotated as superseded/historical.
- Files: `README.md`, `.ai-sync/ARCHITECTURE.md`, `.ai-sync/ACTIVE_STATE.md`, `.ai-sync/CHANGELOG.md`, `SYSTEM_FEATURES_REPORT.md`, `docs/db-migration-plan.md`, `docs/spec-implementation-plan.md`.

## 2026-12-31 — Skill prune to recommended set
- Moved 299 unused `.opencode/skills/*` (other stacks, verticals, ECC/meta bloat, duplicate clusters, one-offs) to reversible archive `~/.agents/skills-archive/iti-system-prune-2026-12-31/opencode-skills/`; kept 44 core skills. Archived 9 global Strix duplicates in `~/.agents/skills/` (repo `.agents/skills/` copy kept; global now only `agent-reach`, `microsoft-foundry`).
- Added 6 repo-specific skills: `nextjs-16-app-router`, `drizzle-postgres`, `iti-sheets-postgres-sync`, `nextauth-security`, `tailwind-v4`, `vitest-testing`. Final project skills: 50 (`.opencode/skills/`) + 9 (`.agents/skills/` Strix).
- Verified all `.opencode/opencode.json` instruction-referenced skill files still exist. Not committed.

## 2026-12-31 — OpenCode tooling setup
- Installed/adapted EGM skills for OpenCode (.opencode/skills/egm* + support dirs), installed Strix skills (.agents/skills/*), added FreeLLMAPI MCP config in .opencode/opencode.json, installed Agent Reach (official) locally, and adapted Anthropic skill packs + converted commit/feature-dev/review-pr commands/agents.

## 2026-12-31 — Test account defaults + editable system role permissions
- **Test accounts:** `lib/users.ts` auto-seeds the 4 default test accounts (`admin@iti.local`, `system@iti.local`, `instructor@iti.local`, `coordinator@iti.local`) only on first bootstrap when the user store is empty, with default password `1234` (override via `TEST_ACCOUNTS_DEFAULT_PASSWORD`). They are not permanent: system admin can delete them and create more test accounts. `lib/userProfile.ts` treats any `@iti.local` account as a test account (profile-exempt). Existing accounts are never overwritten. Documented in `README.md` and `.env.example`.
- **System role permissions editable (except system_admin):** `lib/roleStore.ts` allows system_admin to update permissions for built-in roles except `system_admin`. `lib/permissions.ts` supports `baseRolePermissions` override; `lib/users.ts` + `lib/auth.ts` resolve built-in role permissions from role definitions so changes take effect. `app/(dashboard)/admin/roles/roles-client.tsx` unlocks editing for non-system_admin system roles while keeping delete system-role blocked.
- **Validation:** `npx tsc --noEmit` clean; `npm run lint` (touched files) clean; `npm test` green (87 files, 732 tests).
- Files: `lib/users.ts`, `lib/roleStore.ts`, `lib/permissions.ts`, `lib/auth.ts`, `app/(dashboard)/admin/roles/roles-client.tsx`, `README.md`, `.env.example`, `.ai-sync/ACTIVE_STATE.md`, `.ai-sync/CHANGELOG.md`.
## 2026-12-30 — Interview schedule: auto people count (no manual capacity)
- `app/(dashboard)/interviews/schedule/page.tsx`: computes slot people count automatically from registration rows (matched by normalized course + round); no capacity limit.
- `app/(dashboard)/interviews/schedule-client.tsx`: removed manual Capacity input and manual "Set booked" action; table shows auto People count only.
- `app/(dashboard)/interviews/schedule-actions.ts`: `saveInterviewSlotAction` no longer requires capacity (stores capacity 0 / unlimited); overlap validation retained.
- Validation: `npx tsc --noEmit` clean; `npm run lint` clean (touched files).
## 2026-12-30 — "Fix everything" PG cutover hardening + durable cron queue
- **PG-aware DB core/migration:** `lib/db.ts` routes sync-meta/registration/round/enrollment/course-config helpers through `pgDocumentsEnabled()` + `collection_documents` (Loki fallback kept). `lib/db/migrate.ts` replaced remaining Loki-only migrate/sync sections with PG-aware helpers; `syncSheetsSourceToDb()` remains ingest-only for `Form_Responses_1` + round tabs; `syncAllFromDbToSheets()` still never overwrites `Form_Responses_1`/round tabs.
- **Durable Sheets-sync queue:** new `lib/server/syncJobStore.ts` (durable job records in `collection_documents`/Loki fallback) with idempotency key, lease claim, attempt count, retry/backoff, job status. `app/api/cron/sync/route.ts` enqueues/claims jobs (`x-idempotency-key` or hourly bucket), records durable status/result, keeps Redis lock; backup/divergence reads are PG-aware.
- **Rate-limit persistence:** `lib/rateLimit.ts` persists buckets to PG `collection_documents` when `DATA_BACKEND=postgres` (Redis async limiter still used when configured).
- **Validation:** `npx tsc --noEmit` clean, `npm run lint` clean, `npm test` green (85 files, 726 tests). Build not run (node processes present / known OOM in this env).
- Files: `lib/db.ts`, `lib/db/migrate.ts`, `lib/rateLimit.ts`, `lib/server/syncJobStore.ts`, `app/api/cron/sync/route.ts`, `.ai-sync/ACTIVE_STATE.md`, `.ai-sync/CHANGELOG.md`.
## 2026-12-30 — Multi-instance foundation (incremental, LokiJS still default)

- **Infra scaffold (no cutover):** Added `docker-compose.dev.yml` (Postgres/Redis/MinIO), env placeholders in `.env.example` (`DATA_BACKEND`, `DATABASE_URL`, `REDIS_URL`, S3/MinIO vars, `STORAGE_BACKEND`), Drizzle scaffold (`drizzle.config.ts`, `lib/server/db/schema.ts`, `lib/server/db/client.ts`) and npm scripts (`db:generate/migrate/studio`) plus deps (`drizzle-orm`, `drizzle-kit`, `postgres`, `ioredis`, `@aws-sdk/client-s3`). LokiJS remains default runtime.
- **Shared multi-instance primitives:** Redis client/lock helpers (`lib/server/redis.ts`, `lib/server/locks.ts`); `checkRateLimitAsync()` uses Redis when `REDIS_URL` is set (fallback to existing local/Loki behavior). Staff auth login, mobile login, and mobile API rate limits use async distributed limiter. Cron sync uses Redis distributed lock when configured.
- **Realtime/uploads:** Emitter adds optional Redis pubsub bridge for cross-instance SSE/event fanout (`lib/emitter.ts`, no-op without `REDIS_URL`). New S3/local storage adapter (`lib/server/storage/index.ts`) wired into avatar save/read/delete (`lib/avatars.ts`) with local fallback for old files.
- **Validation:** `npm run lint` (touched files) clean, `npx tsc --noEmit` clean, `npm test` green (85 files, 726 tests) after updating `lib/mobileApiAuth.test.ts` mock for `checkRateLimitAsync`. Build not run (no `.next` build attempted in this pass).
- **Dev env bring-up (2026-12-30):** Fixed local Docker blocker by removing stale broken Ubuntu WSL distro (missing ext4.vhdx); Docker Desktop restarted. Added missing local `.env.local` keys for Postgres/Redis/S3 (existing secrets preserved). Replaced MinIO/LocalStack in `docker-compose.dev.yml` with `adobe/s3mock` (initial `iti-uploads` bucket) due image pull/license issues. Dev stack running and `npm run db:migrate` applied (7 tables). Running app needs restart to pick up new `DATA_BACKEND=postgres` env.
- **Remaining for full redesign:** make `lib/db/migrate.ts` + `lib/server/syncJobState.ts` Postgres-aware, migrate remaining domain stores from LokiJS to Postgres/Drizzle behind `DATA_BACKEND`, add durable queue worker for Sheets sync with idempotent retries, DB-backed session invalidation/versioning, restart+smoke-test on real Postgres, and run/build verification in target deploy env.







## 2026-12-28 — Security hardening + i18n removal (English-only)
- **Security:** `app/api/mobile/auth/login/route.ts` + `lib/mobileApi.ts` now route per-IP rate limiting through `lib/rateLimit` honoring `TRUST_PROXY` (blocks `X-Forwarded-For` spoofing bypass). `.env.example` no longer commits `ADMIN_PASSWORD=admin123` or test-account passwords (placeholders only).
- **i18n / Arabic removal:** Deleted `lib/i18n.*`, `lib/studentPortalI18n.*`. Notifications (`lib/notifications/templates.ts`, `dispatch.ts` + tests) are English-only (`locale`/`pick`/Arabic removed). `app/student-portal/student-portal-client.tsx` rewritten English-only (no locale state, `dir`/`lang`, or Arabic strings). `app/student-portal/actions.ts` drops `locale` param and Arabic messages. `app/(dashboard)/interviews/actions.ts` drops the now-dead `locale` column reading from the notification chain.
- Files: `.env.example`, `app/api/mobile/auth/login/route.ts`, `app/student-portal/actions.ts`, `app/student-portal/student-portal-client.tsx`, `app/(dashboard)/interviews/actions.ts`, `lib/mobileApi.ts`, `lib/notifications/templates.ts`, `lib/notifications/dispatch.ts`, `lib/notifications/templates.test.ts`, `lib/notifications/dispatch.test.ts`; deleted `lib/i18n.ts`, `lib/i18n.test.ts`, `lib/studentPortalI18n.ts`, `lib/studentPortalI18n.test.ts`.
- Verification: `npx tsc --noEmit` 0 errors; `npm test` 81 suites / 711 tests green; `NODE_OPTIONS='--max-old-space-size=4096' npx next build --webpack` green; eslint clean on touched files.

## 2026-12-27 — Curriculum, audit metadata, sync bookkeeping, exam appeals, soft-delete
- **Curriculum (1):** `CourseProfile` gains normalized `outcomes[]` + `modules[]` (`lib/courseProfile.ts` `normalizeOutcomes`/`normalizeModules`, limits, back-compat for legacy profiles); store/action pass-through; editor + overview in `course-profile-client.tsx`. Lessons deferred per product decision.
- **Audit/notifications (5):** `ActivityEntry` gains optional `objectType/objectId/metadata` (allowlist sanitizer drops phone/NID/password/token keys; Sheets column F `MetadataJSON`, legacy A:E rows still parse); new `notification_logs` DB collection via `lib/notificationLogStore.ts` (recipient masked), wired into `sendNotification`, shown on `/admin/logs`; new actions `appeal-filed`/`appeal-decided`.
- **Sync bookkeeping (6):** new `sync_tab_state` collection + `lib/syncStateStore.ts`; push records per-section, pull records summary; DB Sync panel shows last-run-per-tab table.
- **Exam appeals (7):** pure outcome logic in `lib/appeal.ts` (`reject|void|retake|grade_override`, score validated vs maxScore, pass recomputed on override); DB/Sheets store `lib/examAppealStore.ts` (`ExamAppeals` tab, registered system/Data Manager tab); staff file + admin decide actions in interviews/exam with structured audit logs; AppealsPanel on the exam page.
- **Soft-delete (8):** `lib/softDelete.ts` helpers; manual tasks (`deletedAt`, restore action), interview assignments (`DeletedAt` col J, restore), interview slots (`status=archived`, restore), course configs (`DeletedAt` col H, archive/restore actions). Excluded by design: users, round tabs, Data Manager raw edits, course files.
- Verification: `npm run lint` clean, `npx tsc --noEmit` clean, `npm test` green (81 files, 710 tests), `NODE_OPTIONS='--max-old-space-size=4096' npx next build --webpack` green.

## 2026-12-25 — Audit residuals / drill hardening
- `package.json`/lock: added override `next-auth.nodemailer=11.3.0` so installed tree satisfies audit; `npm audit --omit=dev` reports 0 vulnerabilities. Remaining full-audit items are dev-only (localtunnel/axios, vitest/tinypool) with breaking upgrades; not production-shipped.
- Backup drill: encrypted-envelope round trip verified locally with `scripts/drill-restore-backup.mjs` (`BACKUP DRILL OK`, encrypted payload). Host/staging restore and disk-permission/encrypted-volume controls remain deployment-environment tasks.
- Secret-history check: no `.env`/`.env.local`/`data/iti.db.json` names found in git history; no purge/rotation performed (no leak evidence; rotation requires secret owner/platform access).

## 2026-12-25 — Remaining risk fixes (code/ops-hardening)
- `app/student-portal/actions.ts`: stale-row guard for consent write (re-read/verify identity before update, fresh scan fallback) to prevent wrong-row consent writes.
- `app/api/cron/sync/route.ts`, `scripts/restore-db-backup.mjs`, `scripts/drill-restore-backup.mjs`, `docs/backup-restore-runbook.md`, `.env.example`: optional DB backup encryption-at-rest/in-transit (`DB_BACKUP_ENCRYPTION_KEY`, AES-256-GCM envelope), restore/drill decryption support, drill script + runbook drill step. Local drill executed on sample backup (`BACKUP DRILL OK`).
- `app/(dashboard)/classroom/actions.ts`, `app/(dashboard)/announcements/actions.ts`: added missing mutation audit logs (classroom add/remove column, round settings save, project grade sync, task integrity flag; announcement archive).
- `lib/actionRoleGuards.test.ts`: added server-action role-guard regression tests (db-sync actions unauthorized, settings actions unauthorized, course admin-only actions reject non-admin).
- Security/deps: upgraded `next`/`eslint-config-next` to 16.5.3 and `nodemailer` to 11.3.0; ran `npm audit fix`. No `.env`/DB secrets found in git history names. Remaining npm audit items are upstream-constrained (next-auth nested nodemailer; dev-only vitest/tinypool breaking upgrade) — no code path uses next-auth email provider.
- Verification: `npm run lint` clean, `npx tsc --noEmit` clean, `npm test` green (78 files, 693 tests), `NODE_OPTIONS='--max-old-space-size=4096' npx next build --webpack` green.

## 2026-12-25 — Grades finalize stale-row guard
- `app/(dashboard)/grades/actions.ts`: resolve live `SystemUsers` sheet row by email before revoking instructor/coordinator round access during finalize (avoids stale `rowIndex` writes when rows shift). Skips missing rows safely.
- Verification: `npm run lint` clean, `npx tsc --noEmit` clean, `npm test` green (77 files, 689 tests).

## 2026-12-25 — Course/schedule mutation audit logging
- Added `logActivity` (system-change, no PII) for admin mutations: interview slot booked-count update in `app/(dashboard)/interviews/schedule-actions.ts`; course resource add/remove, interview-required toggle, and assessment-mode toggle in `app/(dashboard)/courses/actions.ts`.
- Verification: `npm run lint` clean, `npx tsc --noEmit` clean, `npm test` green (77 files, 689 tests).

## 2026-12-25 — DB sync mutation audit logging
- Added `logActivity` (system-change, no PII) for admin/system_admin DB sync actions in `app/(dashboard)/db-sync/actions.ts`: push DB->Sheets, pull Sheets->DB, run backup sync job, one-time migrate Sheets->DB. Export-backup download log unchanged.
- Verification: `npm run lint` clean, `npx tsc --noEmit` clean, `npm test` green (77 files, 689 tests).

## 2026-12-25 — Quiz mutation audit logging
- Added `logActivity` (system-change, no PII) for admin/system_admin quiz mutations in `app/(dashboard)/quizzes/actions.ts`: save/archive question, save sections, save/archive variant, save course binding, import questions. Existing definition save/archive logs unchanged.
- Verification: `npm run lint` clean, `npx tsc --noEmit` clean, `npm test` green (77 files, 689 tests).

## 2026-12-25 — API route auth/role-matrix regression tests
- Expanded `lib/apiAuthGuards.test.ts` to cover unauthenticated/role-forbidden guards for `POST /api/avatar` (401 unauth, 403 non-system_admin editing another user), `GET /api/avatar/[token]` (401), `POST/DELETE /api/course-files` (401 unauth, 403 non-admin role), and `GET /api/course-files/[token]` (401 unauth, 403 disallowed role). No production behavior changed.
- Verification: `npx vitest run lib/apiAuthGuards.test.ts` (17 tests), `npm run lint` clean, `npx tsc --noEmit` clean, `npm test` green (77 files, 689 tests).

## Announcements + Chat system (2026-12-25)
- Announcements (DB-primary `announcements`/`announcement_reads`, Sheets backup): admin/system_admin can create/archive announcements targeted to everyone, specific roles, and/or specific persons; all roles see visible feed, mark read, unread filter. Routes: `/announcements` (+ actions/client/page). SSE: `announcement:new/update`.
- Chat (DB-primary `chat_channels`/`chat_messages`/`chat_reads`, **no Sheets backup by design**): role groups (coordination=everyone, instruction=admins+system_admin+instructors, admins=admins+system_admin), course-level + round-level groups, task groups, DMs, and admin/system_admin-created custom groups. Membership/visibility enforced server-side. Task/round/course groups auto-hide when finalized/no assignees/removed from task (derived via `ensureDerivedChannels`), but chats are never deleted; system_admin archive view + JSON export. Routes: `/chat` (+ actions/client/page). SSE: `chat:message`.
- Wiring: `lib/db.ts` collections added; `lib/db/migrate.ts` backs up announcements/reads (chat excluded); stream route emits announcement/chat events; sidebar/mobile-nav get Announcements/Chat for all roles + unread badges via `/api/unread-counts`; manual task store invalidates chat cache on task changes.
- Live Board fixes: URL-persisted tab (`?tab=`), avatar URLs via `avatarUrlFor`, names/photos link to `/admin/users/[email]`.
- Verification: `npm test` 72/650 green, `npx tsc --noEmit` clean, eslint clean on touched files, `NODE_OPTIONS='--max-old-space-size=4096' npx next build --webpack` green (2026-12-25).

## Live Board + manual task manager (2026-12-24)
- Live Board: added `Print report` (window.print) + `Export CSV` and a print-only full report section (ongoing courses, people/tasks, manual tasks).

- New admin page /admin/live-board (app/(dashboard)/admin/live-board/page.tsx + live-board-client.tsx + actions.ts) showing ongoing (non-finalized) courses/rounds as cards (course, round, time, hall, instructors, coordinators) and system-user cards (avatar, name, role, assigned rounds with time/hall, manual tasks with time/status, and "also enrolled as student" badges matched by email/phone/nationalId).
- Manual task manager/assigner: DB-first manual_tasks collection (lib/db.ts) + pure model (lib/manualTasks.ts) + store with Sheets backup tab ManualTasks (lib/manualTaskStore.ts) + admin actions (create/assign/status/delete). Wired into DB->Sheets push (lib/db/migrate.ts) and Sheets->DB pull migration.
- Round settings extended with scheduleTime and hall (lib/roundSettings.ts/store/validation/defaults) and editable in Classroom Round Settings modal (classroom-table.tsx) so Live Board cards can show time/hall.
- Sidebar: added "Live Board" nav item under Command (admin). Verification: 
pm test 72/650 green, 
px tsc --noEmit clean, eslint clean on touched files. Browser visual smoke not run in this pass.

## Per-course assessment mode (2026-12-24)
- Added assessmentMode to course config (manual_grading default, exam option): lib/courseConfig.ts (type/normalize/parse/validate), lib/courseConfigStore.ts (DB+Sheets A:G with backward-compat parse), lib/db/migrate.ts (Courses push includes AssessmentMode).
- New admin action setCourseAssessmentModeAction (app/(dashboard)/courses/actions.ts); setCourseInterviewRequiredAction preserves assessment mode.
- Course profile UI (app/(dashboard)/courses/[slug]/page.tsx + course-profile-client.tsx) shows/edits "Interview required" and "Assessment type" (manual interviewer grading / exam) per course.
- Tests updated: lib/courseConfig.test.ts (includes legacy/new row parsing + default). Verification: 
pm test 72/650 green, 
px tsc --noEmit clean, eslint clean on touched files.

## SSE stream direct-visit fix (2026-12-24)
- app/api/stream/route.ts: when request Accept does not include 	ext/event-stream (direct browser navigation), return a small HTML explanation page instead of an endless 	ext/event-stream response (prevents browser "download" on direct URL visit). Normal EventSource requests unchanged.

## Follow-up risk fixes (2026-12-24)
- Wired previously-unwired pure modules into real flows: lib/quizCategoryPlanner.ts used by lib/quizBankWarnings.ts and lib/quizImportValidation.ts; lib/quizImport.ts duplicate detection wired into quizImportValidation.ts (used by quizzes import action); lib/quizGradeSync.ts is now the interview quiz-sync import surface (app/(dashboard)/interviews/actions.ts) delegating to lib/quizScore.ts; lib/noShowStatus.ts 
ormalizeNoShowStatus used in interview status actions; lib/appeal.ts wired via canAppealExamAttempt() helper in lib/examAttempts.ts; lib/ambassadorEmails.ts used by admin users UI ("Generate from name" email).
- WhatsApp notifications hardened in lib/notifications/dispatch.ts: explicit WHATSAPP_PROVIDER modes (meta|twilio|webhook|dry-run) with real Meta Cloud API/Twilio/webhook support and explicit dry-run logging when unconfigured (no silent fake-send ambiguity).
- Secondary tablist: app/(dashboard)/data-manager/data-manager-client.tsx view toggle now uses animated pill glide with reduced-motion guard (quiz editor/admin/ops/courses/student/user profile already had pill glide).
- Verification: 
pm test 72 suites / 649 tests passed; 
px tsc --noEmit clean; eslint clean on touched files.
- NOT done (requires explicit confirmation): historical git blob purge for 0136c9ea:data/iti.db.json (history rewrite/force-push).
- Files: app/(dashboard)/interviews/actions.ts, app/(dashboard)/admin/users/users-client.tsx, app/(dashboard)/data-manager/data-manager-client.tsx, lib/quizBankWarnings.ts, lib/quizImportValidation.ts, lib/quizGradeSync.ts, lib/notifications/dispatch.ts, lib/examAttempts.ts, .ai-sync/ACTIVE_STATE.md, .ai-sync/CHANGELOG.md, SYSTEM_FEATURES_REPORT.md.

## UI micro-interactions (shared primitives) (2026-12-24)
- `components/ui/button.tsx`: added `status` (`idle|loading|success|error`) button-to-progress morph (in-place progress bar + success/error handoff) while keeping `loading` compat; optional `magnetic` prop (opt-in).
- `components/ui/magnetic.tsx`: new magnetic-hover wrapper (damped spring, reduced-motion safe).
- `components/ui/motion-card.tsx`: subtle velocity-tilt (clamped, springs back, reduced-motion safe) for MotionCard/Bento/Stat cards.
- `components/ui/table-skeleton.tsx`: skeleton reveal uses motion fade/stagger (handoff-friendly) with reduced-motion guard.
- `components/layout/header.tsx`: account menu now origin-aware animated open/close (transform-origin top-right).
- `components/ui/entity-report-menu.tsx`: report menu now origin-aware animated open/close (origin based on open direction).
- `components/layout/global-search.tsx`: search expands from compact icon to full input (spring width/focus continuity, Escape/blur collapse).
- `components/layout/theme-toggle.tsx`: toggle squash on press + icon transition (reduced-motion safe).
- `app/(dashboard)/db-sync/db-sync-panel.tsx`: uses Button `status` for action progress/success/error feedback.
- `app/(dashboard)/quizzes/[quizId]/quiz-editor-client.tsx`: tab pill glide (shared animated indicator).
- Verification: `npx tsc --noEmit` clean; `npm test` 72/649 green; eslint clean on touched files. Dev server on :3000 was hot-reloading; browser snapshot tool had frame errors so visual confirmation was limited to code-level + passing checks.

## Manual end-to-end smoke (dev) (2026-12-24)
- Ran `npm run dev` (Next.js 16.3.5 Turbopack, :3000) and exercised the app in a browser.
- Auth/routing: unauthenticated `/` → `/login?callbackUrl=%2F`; `admin@iti.local` (admin) and `system@iti.local` (system_admin) both logged in and landed on `/admin`.
- DB-first reads: dashboard showed 1583 applicants (matches DB `applicants` 1583 from populate-through); `/interviews` loaded registration data (courses/university filters + applicant table); `/classroom` loaded ("No active rounds" — no round tabs/enrollments in DB).
- DB Sync (`/db-sync`, system_admin-only): all 4 buttons present (Push DB→Sheets, Pull Sheets→DB, Run Full Sync Job, One-time Sheets→DB Migration). Push and Pull each raised a native confirm dialog (Pull dismissed). Push DB→Sheets ran against real Sheets and completed: "Push DB → Sheets completed (1623 records backed up)."
- Console: favicon 404s only, no app errors. Server: no app errors (pre-existing CSS `has-text` warning only). Local temp system@iti.local password reset used for login was restored; no tracked files changed.
- Files: `.ai-sync/ACTIVE_STATE.md`, `.ai-sync/CHANGELOG.md`.

## Code review fixes (2026-12-24)
- `lib/db.ts`: module header now states the DB is primary and Sheets the backup; `course_configs` added to the collections list; dead `loadDb()` removed (no callers).
- `lib/users.ts`: new exported `SYSTEM_USERS_HEADERS` (canonical SystemUsers tab headers; D/E/F blank) used by the SystemUsers bootstrap; `dbUserToSystemUser` now maps `rowIndex` from the DB doc so migrated users resolve their sheet row for best-effort backups.
- `lib/db/migrate.ts`: SystemUsers push uses `SYSTEM_USERS_HEADERS`; Push no longer skips known zero-row rounds/registration (stale backup rows are cleared); ActivityLog push preserves the newest-first order.
- `lib/quizBankStore.ts`: when the Sheets quiz-bank read fails after a mutation, fall back to the DB copy instead of returning an empty bank.
- Verification: `npm test`: 72 suites / 649 tests; `npx tsc --noEmit`: 0 errors; eslint clean on touched files.

## DB-primary flip: Sheets becomes the backup (2026-12-24)
- `lib/db.ts`: added `course_configs` collection + registration/round storage (`saveDbRegistration`/`getDbRegistration`, `saveDbRound`/`getDbRound`/`listDbRounds`/`deleteDbRound`, headers in `sync_metadata`).
- `lib/googleSheets.ts`: DB-first reads for registration rows/headers and round tabs (populate-through on Sheets fallback), DB round union in tab list, `fetchSheetRowsDirect` + `syncSheetTabToDb` refresh helpers, DB refresh hooks in `allocateToRound`/`updateSheetRow`/`addSheetRow`/`updateRoundStatuses`.
- `lib/db/migrate.ts`: Pull now also imports registration + every round tab + finalized rounds + course configs + quiz bank; `syncAllFromDbToSheets` implemented for real (per-tab overwrite with header preservation + tail clearing, empty collections skipped); `refreshTabsInDb` for queue hooks.
- Stores flipped DB-first reads + DB-first writes (Sheets backup best-effort): `lib/users.ts` (+ reorder helper/sort), `lib/auth.ts`, `lib/interviewAssignments.ts`, `lib/roundSettingsStore.ts`, `lib/courseQuizStore.ts`, `lib/examAttemptStore.ts`, `lib/certificateStore.ts`, `lib/activityLogStore.ts`, `lib/finalizedRounds.ts`, `lib/courseConfigStore.ts`, `lib/quizBankStore.ts` (dirty-flag DB-first), `lib/avatars.ts`.
- User mutation sites DB-first: `app/(dashboard)/admin/users/actions.ts`, `app/(dashboard)/profile/actions.ts`, `app/forgot-password/actions.ts`, `app/reset-password/actions.ts`, classroom `toggleStaffForRound`.
- Refresh hooks: `app/(dashboard)/classroom/actions.ts` (row sync, structure, delete→`deleteDbRound`, kick, disqualify, project sync, generate), `app/(dashboard)/grades/actions.ts` (finalize/unfinalize + users re-mirror for staff revocation), `app/(dashboard)/interviews/actions.ts` (status update + allocation direct path), `app/(dashboard)/data-manager/actions.ts` (row/bulk deletes), `app/student-portal/actions.ts` (consent), `lib/sheetsWriteQueue.ts` (refresh touched tabs on job done/partial-fail).
- Buttons functional again: `app/(dashboard)/db-sync/{actions.ts,db-sync-panel.tsx}` — Push DB→Sheets (backup), Pull Sheets→DB (restore), Run Full Sync Job (backup), Sheets→DB Migration, all with confirm dialogs; `app/api/cron/sync/route.ts` nightly job now backs up DB→Sheets.
- Verification: `npm test`: 72 suites / 649 tests; `npx tsc --noEmit`: 0 errors; eslint clean; `npx next build --webpack`: green.

## Fix DB corrupt-backup regression + XLSX row cap (2026-12-24)
- `lib/db.ts` + `lib/db.test.ts`: corrupt-file preservation restored for ALL load failures (only transient EBUSY/EPERM/EACCES rethrow); added explicit Loki serialized-shape validation (`collections` array) because `loadJSON` silently accepts wrong-shape JSON and loads empty. New regression test for the wrong-shape case.
- `lib/xlsxReader.ts` + `lib/xlsxReader.test.ts`: `MAX_ROWS = 100_000` cap on sheet row indices before gap-padding allocation (crafted `r="999999999"` previously attempted ~1e9 row allocations and crashed the worker); new regression test.
- Verification: `npm test`: 72 suites / 649 tests; `npx tsc --noEmit`: 0 errors; eslint clean on touched files. (Build still blocked by C: ~0.03GB free / `ENOSPC`.)

## Independent review of v10 batch (2026-12-24)
- Verified independently: `npm test` 72 suites / 647 tests green; `npx tsc --noEmit` 0 errors; `npm run lint` clean. The intermediate WIP issues from the paused session (`profile/actions.ts` accidental `pwLimit`/`found` merge, missing `asSheetText` imports in `grades/actions.ts` + `lib/googleSheets.ts`, unused `getLiveSystemUsers`) are all resolved in the current tree.
- Findings left for follow-up (not fixed in this review): (1) `lib/db.ts` corrupt-file preservation now only covers `SyntaxError` — other load errors start empty without backing up the file; (2) `lib/xlsxReader.ts` row alignment trusts the sheet `r=` attribute with no row cap (crafted huge row numbers can force huge allocations; inflate itself is capped at 15MB); (3) certificate IDs remain deterministic/low-entropy (`CERT-{course}-{round}-{last4}`), mitigated only by the `/verify` rate limit.
- Build blocker is environmental: C: has ~0.03GB free, so `next build` fails with `ENOSPC` before completing. Still unwired (pre-existing): `lib/appeal.ts`, `lib/noShowStatus.ts`, `lib/quizCategoryPlanner.ts`, `lib/quizImport.ts`, `lib/quizGradeSync.ts`, `lib/ambassadorEmails.ts`; WhatsApp send remains a webhook shim.

## v10 Full Review Remediation — Batches 1 + 2 + 3 + 4 (2026-12-24)
- **Batch 1 (Exam Kiosk, Quiz Editor & Notifications):** `lib/examToken.ts`, `lib/examToken.test.ts`, `proxy.ts`, `app/exam-kiosk/page.tsx`, `app/(dashboard)/interviews/exam/{actions.ts,page.tsx,exam-start-form.tsx,exam-kiosk.tsx}`, `app/(dashboard)/quizzes/[quizId]/{quiz-editor-client.tsx,questions-tab.tsx,sections-tab.tsx,definition-tab.tsx}`, `app/(dashboard)/interviews/actions.ts`, `lib/notifications/dispatch.ts`: added standalone public `/exam-kiosk` route signed by `examToken` (with optional `randomize?: boolean`), wired `selectQuestions` + `computeQuestionMarks` + payload caps, debounced leave-only screen-change tracking (1 event per switch), course `<datalist>` + isolated launch card, quiz editor option/state-sync/bound-warning/`try/catch` fixes, stopped premature `Waitlist`/`Scheduled` notifications, and added `SMTP_EMAIL`/`SMTP_PASSWORD` fallback.
- **Batch 2 (Security, SystemUsers Write Safety & RBAC):** `lib/users.ts`, `app/forgot-password/actions.ts`, `app/reset-password/actions.ts`, `app/(dashboard)/profile/actions.ts`, `app/(dashboard)/classroom/actions.ts`, `lib/avatars.ts`, `lib/rateLimit.ts`, `lib/rateLimit.test.ts`, `lib/auth.ts`, `app/student-portal/actions.ts`, `app/verify/page.tsx`, `lib/studentProfileToken.ts`, `lib/studentProfileToken.test.ts`, `app/(dashboard)/student/actions.ts`, `lib/courseQuizStore.ts`, `lib/courseConfigStore.ts`, `lib/finalizedRounds.ts`, `lib/roundSettingsStore.ts`, `app/(dashboard)/grades/actions.ts`, `lib/googleSheets.ts`, `app/(dashboard)/interviews/actions.ts`, `lib/studentReportsStore.ts`, `app/(dashboard)/admin/{page.tsx,admin-analytics.tsx}`, `app/(dashboard)/data-manager/tab-loader.tsx`, `app/api/avatar/route.ts`, `app/(dashboard)/db-sync/page.tsx`: added live row lookup before `SystemUsers` writes, `TRUST_PROXY_HEADER` + `effectiveIpLimit` + `(ip, email)` & spray login throttling, strict `sub` token binding, `RAW`/`asSheetText` + row-0 skips + formula-prefix round rejection, RSC PII minimization (`studentReportsStore`, `AdminAnalytics`), normalized `SystemUsers` redaction match, and `system_admin` gates on non-self `/api/avatar` and `/db-sync`.
- **Batch 3 (Data Integrity, Parsers & Sync):** `app/(dashboard)/interviews/actions.ts`, `app/(dashboard)/classroom/actions.ts`, `lib/classroomStructure.ts`, `app/(dashboard)/student/actions.ts`, `app/(dashboard)/grades/actions.ts`, `app/(dashboard)/quizzes/actions.ts`, `lib/quizBankImport.ts`, `lib/xlsxReader.ts`, `lib/db.ts`, `lib/envSettings.ts`, `lib/quizScore.ts`, `lib/dataManagerFilter.ts`, `lib/excelExport.ts`, `lib/courseQuiz.ts`, `lib/sheetsWriteQueue.ts`, `lib/studentPortalData.ts`, `lib/studentReports.ts`, `lib/dataManagerAnalyze.ts`, `lib/interviewScheduleStore.ts` (+ matching `*.test.ts` suites): added per-round allocation lock + dedup + sync `batchUpdate` (<=100), pre-read invalidation, strict `day ` matching, projected SSE payloads, rowNumber-keyed finalize totals + max-width `sortRange`, raw A–D import mapping, XML `<rPh>`/`<t/>`/row-gap/MAX_COLS fixes, DB transient I/O rethrow + `SyntaxError`-only corrupt backup, CRLF env parsing, blank-side quizScore rejection, leading-zero decimal detection, XML 1.0 control-char stripping, `courseQuiz` weight/count/duplicate validation, cross-job `paceMs`, portal certs/weights/date sort, case-insensitive report grouping, loop min/max, and UUID slot IDs.
- **Batch 4 (UI, Accessibility & Hygiene):** `app/(dashboard)/quizzes/{page.tsx,quiz-list-client.tsx,new/new-quiz-client.tsx,[quizId]/quiz-editor-client.tsx,[quizId]/variants-tab.tsx,[quizId]/binding-tab.tsx}`, `app/(dashboard)/interviews/{round-allocator.tsx,schedule-client.tsx}`, `app/(dashboard)/courses/{courses-client.tsx,[slug]/course-profile-client.tsx}`, `app/(dashboard)/students/monitor/monitor-table.tsx`, `app/(dashboard)/data-manager/data-manager-client.tsx`, `components/student/student-profile-modal.tsx`, `app/globals.css`, `components/layout/{mobile-nav.tsx,global-search.tsx}`, `components/ui/{global-table-resizer.tsx,resizable-columns.tsx,entity-report-menu.tsx}`, `components/providers/theme-provider.tsx`, `app/(dashboard)/profile/profile-client.tsx`, `app/student-portal/student-portal-client.tsx`, `components/dashboard/dashboard-sections.tsx`, `app/api/course-files/{route.ts,[token]/route.ts}`: unbound import courseOptions, deduplicated quiz headers, ARIA tabs, `try/catch`/busy guards, Light Mode `[data-scrim]` + `:focus-visible`, computed RTL table direction, search spinner & menu z-index fixes, `MotionConfig reducedMotion="user"`, `sr-only` focus-ring file inputs, portal locale persistence/loadError/logout guard, `minTotal` breakdown segment, sanitized download filename, and `DELETE` error handling.
- **Verification:** `npm test`: **72/72 suites (647/647 tests)**; `npx tsc --noEmit`: **0 errors**; `eslint`: **0 errors, 0 warnings** (`next build` skipped while `next dev` runs on `:3000`).

## Expand ESLint global ignores (2026-12-24)
- `eslint.config.mjs`: added `coverage/**`, `*.tsbuildinfo`, `.ai-sync/**`, `.prompts/**`, `.sops/**`, `.vercel/**`, `docs/**`, `public/**`, `uploads/**`, `data/**`, and `*.db.json` to `globalIgnores` alongside existing build/tooling ignores (`.next/**`, `.next-verify/**`, `out/**`, `build/**`, `next-env.d.ts`, `.opencode/**`, `graphify-out/**`, `fix*.js`).
- Verification: `npm run lint` completed in **24.9s** (down from 37.3s), 0 errors, 1 pre-existing WIP warning (`getLiveSystemUsers` unused in `app/(dashboard)/profile/actions.ts`).

## Persist sidebar scroll position (2026-12-24)
- `components/layout/sidebar.tsx` + `components/layout/mobile-nav.tsx`: nav scrollTop saved to `localStorage` (`iti:sidebar-scroll` / `iti:mobile-nav-scroll`) on scroll and restored on mount (stable callback ref, before paint) — the sidebar remounts per page via `DashboardShell`, which reset it to top on every navigation.
- Verification: `npm test`: 72 suites / 642 tests; eslint clean on touched files. (`tsc` errors in unrelated uncommitted WIP files — `grades/actions.ts`, `profile/actions.ts`, `googleSheets.ts` — pre-date this change.)

## Activity Logs tab: session & download auditing (2026-12-21)
- `lib/activityLog.ts` + `lib/activityLog.test.ts`: new actions `login`, `logout`, `login-failed`, `download`; `ACTIVITY_ACTION_LABELS`; pure `filterActivityEntries` (action + text + inclusive date range).
- `lib/auth.ts`: next-auth `events.signIn`/`events.signOut` log sign-ins/sign-outs; failed passwords for real accounts log `login-failed` (unknown emails are never logged, bounding Sheets writes). Dynamic imports keep the middleware bundle clean.
- `app/(dashboard)/admin/logs/page.tsx` + `logs-client.tsx`: admin/system_admin audit page (last 500 events) with action chips, search, action/date filters, "show more" and refresh. `components/layout/sidebar.tsx`: "Activity Logs" link under System.
- `app/actions/audit.ts`: `logDownloadAction` server action (actor from session, whitelisted kind, truncated label, never throws).
- Download auditing wired into `components/ui/entity-report-menu.tsx` (PDF/CSV), `components/ui/excel-export-button.tsx`, `app/(dashboard)/students/monitor/actions.ts` (server-side Excel export) and `app/(dashboard)/data-manager/analyze-panel.tsx` (filtered + grouped CSV).
- Verification: `npm test`: 72 suites / 642 tests; `npx tsc --noEmit`: 0 errors; eslint clean (build skipped while the dev server holds `.next/`).

## Fix avatar clobbered by Edit User save (2026-12-20)
- `app/(dashboard)/admin/users/actions.ts`: `updateUserAction` and `reorderUsersAction` no longer rewrite the Avatar column (J) from a cached read; they write A:I and K:M via `batchUpdate`. Column J is owned exclusively by `/api/avatar` (verified writes), so a Save can no longer erase a freshly uploaded photo.
- Verification: `npm test`: 72 suites / 636 tests; `npx tsc --noEmit`: 0 errors; eslint clean.

## Fix silent Save in Edit User modal (2026-12-20)
- `app/(dashboard)/admin/users/users-client.tsx`: Save is no longer silently disabled when the profile is invalid; submit now reports the exact missing/invalid field, empty required fields show hints after a failed attempt, and errors render directly above the Save button (where the user is looking) with `role="alert"`.
- `app/(dashboard)/admin/users/actions.ts`: Sheets write failures in add/update now return an actionable message ("Make sure the service account has Editor access to the Settings spreadsheet") instead of a raw Google exception.
- Verification: `npm test`: 72 suites / 636 tests; `npx tsc --noEmit`: 0 errors; eslint clean.

## Course interview policy: auto-accept toggle (2026-12-20)
- `lib/courseConfig.ts` + `lib/courseConfig.test.ts`: added `courseConfigKey`, `findCourseConfig`, `isInterviewRequired` (only an explicit Courses row with InterviewRequired=FALSE auto-accepts; unconfigured courses keep the interview gate).
- `app/(dashboard)/courses/{actions.ts,page.tsx,courses-client.tsx}`: `setCourseInterviewRequiredAction` (admin/system_admin) + per-course "Interview required / Auto-accept" pill toggle on directory cards (click never navigates).
- `app/(dashboard)/interviews/actions.ts`: allocation treats an empty Interview as Approved for auto-accept courses (explicit Reject/Waitlist still blocks) and queues Interview=Approved for those rows; activity log records the auto-accepted count.
- `app/(dashboard)/interviews/{page.tsx,round-allocator.tsx}`: passes auto-accept courses to the allocator, includes those students in the allocation pool, and shows an "Auto-accept" chip on matching rows.
- Verification: `npm test`: 72 suites / 636 tests; `npx tsc --noEmit`: 0 errors; eslint clean; `npx next build --webpack`: green.
- Fix: `lib/courseConfigStore.ts` read path no longer attempts to create the missing `Courses` tab (view-only service accounts threw "The caller does not have permission"); only `upsertCourseConfig` ensures the tab on write.

## Review Follow-up: corrupt DB preservation + admin classroom access (2026-12-20)
- `lib/db.ts` + `lib/db.test.ts`: a corrupt/unreadable DB file is now renamed to `<path>.corrupt-<timestamp>` before starting empty in memory (the next save can no longer clobber a recoverable file); regression test asserts the corrupt content is preserved. Header comment corrected to describe Sheets as source of truth with the DB as a read/sync mirror.
- `app/(dashboard)/classroom/{actions.ts,page.tsx}`: restored `admin` access (alongside `system_admin`) for structure edits, delete round, disqualify, round settings, task flags, generate structure, and staff assignment per product decision; scoped instructors remain excluded. `canManageStructure` UI gate now matches.
- `app/(dashboard)/students/monitor/actions.ts`: Excel export no longer drops legitimate `0` grades (`.filter(Boolean)` → keep `0`, drop only `null`/`undefined`/`""`).
- Verification: `npm test`: 72 suites / 633 tests; `npx tsc --noEmit`: 0 errors; eslint clean on touched files.

## v8 Full Review Remediation — Batches 1 + 2 + 3 + 4 (2026-12-19)
- **Batch 1 (Critical Security & DB Safety):** `lib/studentProfileToken.ts`, `lib/studentProfileToken.test.ts`, `app/(dashboard)/classroom/{page.tsx,actions.ts}`, `app/(dashboard)/interviews/page.tsx`, `app/(dashboard)/grades/{page.tsx,actions.ts}`, `lib/dashboardOverview.ts`, `app/(dashboard)/{instructor,coordinator}/page.tsx`, `app/(dashboard)/student/actions.ts`, `app/(dashboard)/students/[id]/page.tsx`, `lib/users.ts`, `lib/interviewAssignments.ts`, `lib/roundSettingsStore.ts`, `lib/courseQuizStore.ts`, `lib/examAttemptStore.ts`, `lib/certificateStore.ts`, `lib/activityLogStore.ts`, `lib/db/migrate.ts`, `lib/rateLimit.ts`, `lib/rateLimit.test.ts`, `lib/auth.ts`, `app/student-portal/actions.ts`, `app/verify/page.tsx`: replaced unencrypted base64url `profileToken` with AES-256-GCM (`pt_<iv>.<tag>.<ct>`) + `viewerEmail` (`sub`) binding; blocked raw phone/ID lookups for non-admins; added `throwOnError` strict readers + `sheetUsers.length > 0` guard + `encryptNationalId` re-encryption in DB sync/migration; gated forwarding headers on `TRUST_PROXY=true`; added staff login per-email throttling + 60s JWT revalidation, Student Portal per-ID throttling, and `/verify` IP throttling.
- **Batch 2 (UI, Theme, Modals & Navigation):** `app/globals.css`, `app/(dashboard)/admin/users/{users-client.tsx,actions.ts}`, `app/(dashboard)/interviews/exam/exam-kiosk.tsx`, `app/(dashboard)/interviews/round-allocator.tsx`, `app/(dashboard)/data-manager/data-manager-client.tsx`, `components/layout/mobile-nav.tsx`, `app/(dashboard)/admin/users/[email]/user-profile-client.tsx`, `app/(dashboard)/students/[id]/student-profile-client.tsx`, `app/(dashboard)/admin/operations/operations-client.tsx`, `app/(dashboard)/classroom/{classroom-table.tsx,classroom-manager.tsx}`, `app/(dashboard)/grades/grades-manager.tsx`, `app/(dashboard)/admin/settings/settings-client.tsx`, `app/(dashboard)/students/monitor/{monitor-table.tsx,page.tsx}`: moved component rules into `@layer components`; fixed Light Mode primary `<Button>`, hover white-on-tint, hover/focus borders, and dark-mode `@media print` vars; added double-delete UI guard + `globalThis` lock + pre-check cache invalidation; disabled Exam Kiosk Enter-submit + hydration/icon fixes; wrapped `RoundAllocator` handlers in `try/catch/finally`; fixed Data Manager Name-column profile button, `try/finally`, tab-switch persistence refs, `min-h-[320px]`; auto-closed `MobileNav` at `>= 768px`; deterministic UTC dates; hoisted `StaffToggleItem` + dialog `busy` + `glow-focus` + `tabular-nums` + unmount cleanup; Classroom delete fallback load + Grades Retry error state; Settings `"Recheck status"` fix; Monitor safe fallback `<Link>`, multi-round badges, removed duplicate `<h1>`.
- **Batch 3 (Data Integrity & Logic):** `lib/roundData.ts`, `lib/dashboardStats.ts`, `lib/dashboardStats.test.ts`, `lib/classroomStatus.ts`, `lib/classroomStatus.test.ts`, `lib/googleSheets.ts`, `lib/excelExport.ts`, `lib/excelExport.test.ts`, `lib/quizBankStore.ts`, `lib/interviewScheduleStore.ts`, `lib/db.ts`, `app/(dashboard)/classroom/actions.ts`, `app/(dashboard)/grades/actions.ts`, `app/(dashboard)/interviews/{actions.ts,schedule-actions.ts}`, `app/(dashboard)/interviews/exam/actions.ts`, `app/(dashboard)/students/monitor/page.tsx`, `lib/studentPortalData.ts`: aligned finalized Grades math/status with `Form_Responses_1` (`finalizedWeights`, `parseGradeScore`, `computeWeightedTotal`, `nationalId`); renamed `DisqualCode` `"total"` → `"minTotal"` + multi-select `universities`/`faculties` in `computeInterviewScoreboard`; Day-1 both-null guard in `computeEffectiveTotal`; fixed `"Attendance Day N"` save lookup, `ownIdx` pre-fill, `mobile`/`الهاتف`, `COURSE_ROSTER_SHEET_ID` blocks; `asSheetText` in `updateSheetRow`/`addSheetRow`, title-based `Form_Responses_1` header cloning, `updateRoundStatuses` invalidation; `preserveAsText` formula neutralization; stopped 5-min negative caching on errors; serialized `saveDb()` + `closeDb()` + `loadJSON` guard; Finalize staff-revoke moved LAST; `syncQuizGradesAction` pre-match scope filter; slot capacity/integer/status guards; respected `quiz.randomize === false` on start and submit.
- **Batch 4 (PII Scrubbing & Hygiene):** `app/(dashboard)/grades/page.tsx`, `app/(dashboard)/interviews/page.tsx`, `app/(dashboard)/profile/{page.tsx,actions.ts,profile-client.tsx}`, `app/(dashboard)/{instructor,coordinator}/page.tsx`, `lib/studentCareer.ts`, `lib/studentAuth.ts`, `lib/studentAuth.test.ts`, `app/(dashboard)/courses/courses-client.tsx`, `app/(dashboard)/interviews/{assignment-manager.tsx,schedule-client.tsx}`, `app/(dashboard)/grades/grades-client.tsx`, `app/(dashboard)/students/[id]/student-profile-client.tsx`, `components/layout/{command-palette.tsx,global-search.tsx}`, `components/student/student-profile-modal.tsx`, `app/(dashboard)/admin/users/users-client.tsx`, `components/ui/global-table-resizer.tsx`, `components/dashboard/registration-trends.tsx`, `app/(dashboard)/admin/admin-analytics.tsx`: scrubbed `finalizedBy`/`createdBy`/`instructors`/`actor`/`issuedBy` for non-admins; blocked shared-phone ID bleed and blank-phone ID-only bypass; generic `/profile` conflict message; `try/finally` + busy guards across 6 forms; `CommandPalette` `z-[80]` + dialog/focus guards; `GlobalSearch` `AbortController`; lazy-mounted `StudentProfileModal` + sequence/focus guards; `minWidth: "100%"` on managed/auto-resized tables, `md:sticky` on Users Role/Actions, filtered `MutationObserver`; theme-aware `RegistrationTrends` + empty states on `AdminAnalytics`.
- **Verification:** `npm test`: **72/72 suites (632/632 tests)**; `npx tsc --noEmit`: **0 errors**; `npm run lint`: **0 errors, 0 warnings** (`next build` skipped while `next dev` holds `:3000`).

## Second Full Review Remediation — Batches 1 + 2 + 3 + 4 (2026-12-19)
- **Batch 1 (Critical Regressions & Core Flows):** `lib/studentProfileToken.ts`, `lib/studentProfileToken.test.ts`, `app/(dashboard)/student/actions.ts`, `app/(dashboard)/students/[id]/page.tsx`, `components/student/student-profile-modal.tsx`, `lib/roundData.ts`, `app/(dashboard)/classroom/{page.tsx,actions.ts,classroom-table.tsx}`, `app/(dashboard)/interviews/{page.tsx,round-allocator.tsx,actions.ts}`, `lib/eligibility.ts`, `app/globals.css`: introduced HMAC-signed `pt_*` student profile tokens so non-admin staff open modals and `/students/[token]` without raw PII; wrapped Light Mode utility overrides in `@layer utilities` with `:not(:checked)`/`:not(:focus)` guards; relaxed `DEFAULT_ELIGIBILITY_POLICY` and made `Pass` eligibility checks advisory (`warning`).
- **Batch 2 (High Security, PII & Sync Cleanup):** `app/(dashboard)/grades/{page.tsx,actions.ts,grades-client.tsx}`, `lib/dashboardOverview.ts`, `app/(dashboard)/instructor/page.tsx`, `app/(dashboard)/coordinator/page.tsx`, `components/dashboard/dashboard-sections.tsx`, `lib/studentAuth.ts`, `lib/studentPortalData.ts`, `lib/unifiedProfile.ts`, `app/(dashboard)/admin/users/actions.ts`, `app/(dashboard)/db-sync/{db-sync-panel.tsx,page.tsx}`, `app/(dashboard)/admin/settings/settings-client.tsx`, `lib/db.ts`, `lib/users.ts`, `lib/activityLogStore.ts`, `lib/db/migrate.ts`: scrubbed phone PII & attached `profileToken` across grades/overview/dashboards; blocked mixed legacy+ID phone-only Student Portal logins; required email match for non-admin self-profile student linking; enforced normalized phone uniqueness on admin user writes; removed dead `Push DB → Sheets` UI; added Windows rename retry + batched migrations & stale pruning.
- **Batch 3 (High UI, Modals, Resizers & Grading/Exam Math):** `lib/scrollLock.ts`, `components/ui/dialog.tsx`, `components/layout/{command-palette.tsx,mobile-nav.tsx}`, `components/ui/global-table-resizer.tsx`, `app/(dashboard)/admin/users/users-client.tsx`, `app/(dashboard)/data-manager/{data-manager-client.tsx,report-preview-modal.tsx}`, `app/(dashboard)/courses/courses-client.tsx`, `app/(dashboard)/interviews/assignment-manager.tsx`, `lib/examAnalytics.ts`, `lib/userStudentMatch.ts`, `app/(dashboard)/admin/users/[email]/user-profile-client.tsx`, `app/(dashboard)/students/[id]/student-profile-client.tsx`, `app/(dashboard)/profile/profile-client.tsx`, `lib/classroomStatus.ts`, `lib/dashboardStats.ts`, `app/(dashboard)/students/monitor/page.tsx`: added ref-counted `lockBodyScroll()`, dialog focus trap/`useId`/`busyRef`, resizer pathname key normalization, modal busy/submit guards, pending-review exclusion from scored exam analytics, `formatExamStatusLabel`, and unified `computeEffectiveTotal` (incl. `minTotal` fix in `lib/dashboardStats.ts`).
- **Batch 4 (Medium/Low Hardening & Polish):** `proxy.ts`, `lib/rateLimit.ts`, `app/student-portal/actions.ts`, `app/forgot-password/actions.ts`, `app/reset-password/actions.ts`, `app/api/avatar/route.ts`, `lib/dates.ts`, `lib/interviewFilter.ts`, `lib/dataManagerAnalyze.ts`, `lib/excelExport.ts`, `lib/validators.ts`, `lib/googleSheets.ts`, `lib/sheetsWriteQueue.ts`, `app/(dashboard)/interviews/exam/{exam-kiosk.tsx,actions.ts}`, `app/(dashboard)/quizzes/actions.ts`, `app/(dashboard)/students/monitor/{monitor-table.tsx,actions.ts}`, `app/(dashboard)/admin/admin-analytics.tsx`, `app/(dashboard)/classroom/classroom-manager.tsx`: hardened `proxy.ts` static matcher to root-level assets; added `roundName` tab-char validation + `asSheetText` + `invalidateRegistrationHeadersCache`; added globalThis-backed sliding-window rate limiting to student login / forgot-password / reset-password + `randomBytes(32)` + pre-mail cache invalidation + atomic `RAW` `batchUpdate`; added `/api/avatar` upfront `Content-Length` + `formData()` error guards; tightened `parseSheetDate` & trimmed `interviewFilter`; neutralized leading-whitespace/control formulas in CSV/Excel/`asSheetText`/`safeCell` & restricted Excel numeric coercion; fixed `sheetsWriteQueue` outer-catch `failed` count & resumed cache invalidation; added exam kiosk submit mutex/retry, server in-flight `Set`, `passMark >= 0`, quiz empty-string override → `null`, and Student Monitor multi-application filtering, unique keys, `admin`/`system_admin` export gate & 5,000-row cap.
- **Tests & Verification:** Added `lib/studentProfileToken.test.ts` and regression tests across `studentAuth`, `dates`, `interviewFilter`, `examAnalytics`, `classroomStatus`, `excelExport`, `dataManagerAnalyze`, `validators` (`npm test`: 71 suites / 623 tests green; `npx tsc --noEmit`: 0 errors; `npm run lint`: 0 errors, 0 warnings; `next build` skipped while `next dev` runs on `:3000`).

## Full Review Remediation — Batches A + B + C (2026-12-18)
- **Batch A (Recent Regressions):** `app/(dashboard)/profile/actions.ts`, `profile/page.tsx`, `lib/userStudentMatch.ts`, `lib/userStudentMatch.test.ts`, `lib/unifiedProfile.ts`, `app/(dashboard)/admin/users/[email]/page.tsx`, `app/(dashboard)/students/[id]/page.tsx`, `proxy.ts`: added phone uniqueness on self-profile save, skipped test accounts + rejected conflicting 14-digit National IDs & ambiguous phone matches in dual-identity lookups (requiring both National ID + phone for non-admin `/profile` self-view), restricted `proxy.ts` static matcher to known asset extensions so email routes run through auth, and used `status === "issued"` for cert counts.
- **Batch A (UI/Modals/Resizers/Light Mode):** `components/ui/dialog.tsx`, `components/student/student-profile-modal.tsx`, `components/project-sync/ProjectGradeSyncPanel.tsx`, `app/(dashboard)/interviews/assignment-manager.tsx`, `app/(dashboard)/grades/grades-client.tsx`, `app/(dashboard)/admin/users/users-client.tsx`, `components/ui/global-table-resizer.tsx`, `components/ui/resizable-columns.tsx`, `app/(dashboard)/data-manager/data-manager-client.tsx`, `app/(dashboard)/classroom/classroom-table.tsx`, `app/globals.css`, `app/(dashboard)/admin/admin-analytics.tsx`: added ref-counted scroll lock + `busy` guards to `<Dialog>` and unified 4 modals onto it; removed raw `phone` fallback & dark shimmer from `StudentProfileModal`; fixed `GlobalTableResizer` mid-drag `MutationObserver` reset and filter-popover/input resize capture; normalized RTL/empty-state `colSpan`/sticky z-index; fixed remaining Light Mode hover/chart contrast edge cases.
- **Batch B (Security, RBAC & PII):** `app/student-portal/actions.ts`, `lib/studentPortalData.ts`, `app/(dashboard)/student/actions.ts`, `app/(dashboard)/classroom/{page.tsx,actions.ts,classroom-manager.tsx,classroom-table.tsx}`, `app/api/avatar/route.ts`, `app/api/search/route.ts`, `app/(dashboard)/interviews/{round-allocator.tsx,page.tsx}`, `app/(dashboard)/courses/[slug]/page.tsx`: removed unverified cookie phone fallback & pre-filter appointment leakage; restricted student career contact PII & classroom phone column/emails to `isAdmin`; fixed raw `avatarUrlFor` in classroom roster; narrowed 8 classroom structure/staff/delete actions to `system_admin` + finalized/system-tab checks; added pre-buffer 2 MB cap & `system_admin` target guard on `/api/avatar`; stopped non-admin search PII probing & fixed finalized search links; locked 0-assignment instructors & `admin`-only Allocate UI in interviews; removed leaked `updatedBy` & shadowed `DEFAULT_SETTINGS` on course profile.
- **Batch C (Data Integrity, Sync, Grading, Exports & Dead Code):** `lib/db/migrate.ts`, `app/api/cron/sync/route.ts`, `app/(dashboard)/db-sync/actions.ts`, `lib/sheetsWriteQueue.ts`, `app/(dashboard)/admin/operations/page.tsx`, `lib/dates.ts`, `lib/interviewFilter.ts`, `app/(dashboard)/interviews/exam/actions.ts`, `lib/examAttemptStore.ts`, `lib/quizBankStore.ts`, `lib/examAttempts.ts`, `lib/dataManagerAnalyze.ts`, `lib/excelExport.ts`, `app/(dashboard)/students/monitor/{monitor-table.tsx,page.tsx}`, `lib/classroomStatus.ts`, `lib/roundData.ts`, `app/(dashboard)/interviews/exam/exam-kiosk.tsx`, `app/(dashboard)/interviews/{actions.ts,schedule-actions.ts}`, `app/(dashboard)/quizzes/actions.ts`: disabled fake `syncAllFromDbToSheets` stub + pointed cron to `migrateAllFromSheetsToDb`; preserved full `persistedEntries` across multi-crash queue recovery; unified `DEFAULT_SETTINGS` & JSON `screenChanges` parsing on Operations Hub; added local-midnight `YYYY-MM-DD` date parsing & non-empty filter checks; marked auto-graded exams `"graded"`; escaped `USER_ENTERED` sheet updates & removed server import from `examAttempts.ts`; added CSV formula neutralization + UTF-8 BOM and Excel header sanitization + UTF-8 XML header; fixed `quizMin <= 0` status gate, `roundData` exact header filtering + unshifted `rowNumber`, monitor `statusCol`, kiosk timer effect, interview notification course field & `revalidatePath` URLs; deleted unused `badge.tsx`, `input.tsx`, `table.tsx`, `membership-actions.ts`; added regression tests across 7 suites (`npm test`: 70 suites / 610 tests green; `npx tsc --noEmit`: 0 errors; `npm run lint`: 0 errors, 0 warnings).

## Clickable User Profiles & Bidirectional Dual-Identity (Staff + Student) Profiles/Reports (2026-12-17)
- `lib/userStudentMatch.ts`, `lib/userStudentMatch.test.ts`, `lib/unifiedProfile.ts`: added `findMatchingSystemUser` (exact 14-digit National ID → phone → email matching with ID-conflict guard + 5 unit tests), `loadStaffActivity`, `loadStudentExamsForKeys` (using `parseScreenChangesPayload`), `loadLinkedStaffProfile` (PII-scoped by viewer role), and `loadOwnStudentCareerForStaff`.
- `app/(dashboard)/admin/users/users-client.tsx`, `app/(dashboard)/admin/users/[email]/page.tsx`, `app/(dashboard)/admin/users/[email]/user-profile-client.tsx`: made user display names in User Management clickable to `/admin/users/[email]` (`system_admin`-only), showing full Staff Scope & Activity alongside auto-linked Student Rounds, Applications, Exams, Certificates, and a unified Staff + Student PDF/CSV report (`EntityReportMenu`).
- `app/(dashboard)/students/[id]/page.tsx`, `student-profile-client.tsx`, `app/(dashboard)/profile/page.tsx`, `profile-client.tsx`, `app/(dashboard)/admin/users/[email]/user-profile-client.tsx`: surfaced linked Staff profile data & `Staff Profile` tab inside Student 360° (with PII stripped for non-admins and unified report export), surfaced own Student career + exams + certificates inside `/profile` + `Profile Report`, and polished hero KPI strips (full-width non-overflowing bottom grid + pill contact chips + compact 3-column Staff Overview summary hiding empty student sections above the fold) (`npx tsc --noEmit`: 0 errors; `npm run lint`: 0 errors, 0 warnings; `npm test`: 70 suites / 604 tests green).

## Light Theme Parity & Header Uniformity Overhaul (2026-12-17)
- `app/globals.css`, `app/(dashboard)/interviews/round-allocator.tsx`, `app/(dashboard)/interviews/schedule-client.tsx`, `app/(dashboard)/admin/users/users-client.tsx`, `components/layout/theme-toggle.tsx`, `components/ui/chart-tooltip.tsx`, `app/(dashboard)/admin/admin-analytics.tsx`, `components/dashboard/registration-trends.tsx`, `app/(dashboard)/guide/page.tsx`: added `@custom-variant dark` bound to `[data-theme="dark"]`, refined `--panel-2`, remapped muddy `bg-black/20..60` + `bg-rose-950/emerald-950/amber-950` + `bg-white/[0.06..07]/10` + `border-white/*` + `divide-white/*` + soft `text-white`/`hover:text-white` overrides in Light Mode, unified sticky vs scrolling table headers (`bg-[var(--panel-2)]`), fixed `ThemeToggle` focus ring, updated Recharts/HudTooltip to theme tokens, and aligned `guide/page.tsx` tokens to `--panel-2`/`--border-subtle` (`npx tsc --noEmit`: 0 errors; `npm run lint`: 0 errors, 0 warnings; `npm test`: 69 suites / 599 tests green).

## Full-Height Column Wall Dragging Across Every Table (2026-12-17)
- `components/ui/resizable-columns.tsx`, `components/ui/global-table-resizer.tsx`, `app/globals.css`, `app/(dashboard)/interviews/round-allocator.tsx`, `app/(dashboard)/classroom/classroom-table.tsx`, `app/(dashboard)/grades/grades-client.tsx`, `app/(dashboard)/students/monitor/monitor-table.tsx`, `app/(dashboard)/data-manager/data-manager-client.tsx`, `app/(dashboard)/admin/users/users-client.tsx`: added two-sided `detectCellWall` (`SEAM_PX = 6`) across both `<th>` headers and `<td>` body cells (LTR + RTL, with full-table vertical guide line and dragstart conflict guard on `UsersClient` draggable rows) so users can resize any column from anywhere along the entire vertical wall (`npx tsc --noEmit`: 0 errors; `npm run lint`: 0 errors, 0 warnings; `npm test`: 69 suites / 599 tests green).

## Universal Drag-to-Resize Columns Across Every Table (2026-12-17)
- `components/ui/global-table-resizer.tsx`, `app/layout.tsx`, `app/globals.css`, `app/(dashboard)/admin/users/users-client.tsx`: wired `Admin Users` with `useResizableColumns` (multi-sticky left columns + `ResetColumnWidthsButton`) and mounted `GlobalTableResizer` in `RootLayout` so every `<table>` app-wide (Operations, Schedule Slots, Reports, Quiz Questions, Student Profile, Data Manager Analyze/Report Preview, At-Risk, Guide, and RTL Student Portal) supports LTR/RTL column-edge hover highlight, drag-to-resize guide line, double-click width reset, and `localStorage` persistence (`npx tsc --noEmit`: 0 errors; `npm run lint`: 0 errors, 0 warnings; `npm test`: 69 suites / 599 tests green).

## Excel/Word-Style Drag-to-Resize Column Widths (2026-12-17)
- `components/ui/resizable-columns.tsx`, `app/(dashboard)/interviews/round-allocator.tsx`, `app/(dashboard)/classroom/classroom-table.tsx`, `app/(dashboard)/grades/grades-client.tsx`, `app/(dashboard)/students/monitor/monitor-table.tsx`, `app/(dashboard)/data-manager/data-manager-client.tsx`: added reusable `useResizableColumns`, `ColumnResizeHandle` (pointer drag + keyboard arrows + double-click column reset), and `ResetColumnWidthsButton` backed by per-table `localStorage` (`iti-col-widths:*`) with dynamic sticky column left offsets across all five data grids (`npx tsc --noEmit`: 0 errors; `npm run lint`: 0 errors, 0 warnings; `npm test`: 69 suites / 599 tests green).

## Interviews Live Preview Pagination & Page Size Control (2026-12-17)
- `app/(dashboard)/interviews/round-allocator.tsx`: replaced fixed 50-row slice with client pagination (`First` / `Prev` / `Page X of Y` / `Next` / `Last`), a configurable `Rows per page` selector (`25`, `50`, `100`, `250`, `500`), render-time page-1 reset on filter/search/size changes, and scroll-to-top on page navigation while preserving full filtered-set bulk & allocation actions (`npx tsc --noEmit`: 0 errors; `npm run lint`: 0 errors, 0 warnings; `npm test`: 69 suites / 599 tests green).

## Portal Trapped Modals to `document.body` (2026-12-17)
- `components/student/student-profile-modal.tsx`, `components/project-sync/ProjectGradeSyncPanel.tsx`, `app/(dashboard)/interviews/assignment-manager.tsx`, `app/(dashboard)/grades/grades-client.tsx`, `app/(dashboard)/admin/users/users-client.tsx`: portaled all five `fixed inset-0` modals out of `.glass-panel` (`backdrop-filter: blur`) containing blocks into `document.body` at `z-[70]` with `role="dialog"`/`aria-modal="true"`, backdrop-click close, Light Mode close-button hover tokens, body scroll lock + `try/catch/finally` in `StudentProfileModal` (`npx tsc --noEmit`: 0 errors; `npm run lint`: 0 errors, 0 warnings; `npm test`: 69 suites / 599 tests green).

## Post-Fix Confirmation Remediation & System Guide Overhaul (2026-12-17)
- `lib/studentCareer.ts`, `lib/studentCareer.test.ts`, `app/(dashboard)/students/[id]/page.tsx`: backfilled `phone` and unambiguous single-phone legacy enrollment matching when navigating to `/students/<14-digit-id>` with empty `phone`, stopped false `"id-phone-mismatch"` conflicts on clean single-phone lookups, and seeded `candidatePhones` from matched applications for admin exam-attempt resolution (+2 regression tests).
- `app/(dashboard)/courses/[slug]/course-profile-client.tsx`, `app/(dashboard)/interviews/exam/exam-kiosk.tsx`, `app/globals.css`: omitted `"Uploaded By"` report column when `!canEdit` & prevented dangling `"· Added by "` labels for instructors, replaced invalid `[.label-text:has-text]:truncate` with `truncate` (clearing the last CSS optimizer warning), and added Light Mode override for `bg-white/[0.08]`.
- `app/(dashboard)/guide/page.tsx`: overhauled System Guide to reflect real role homes & `proxy.ts` permissions, hybrid LokiJS + Google Sheets + local upload stores, Pipeline Steps 1–6 (Interview Slot Scheduling, Exam Kiosk, Live Operations Hub, Course Profiles, Entity PDF/CSV Reports), 360° Student Profiles, Student Portal, role-aware workflow links, 3-column desktop grid, and semantic Light/Dark tokens (`npm test`: 69 suites / 599 tests green; `npx tsc --noEmit`: 0 errors; `npm run lint`: 0 errors, 0 warnings; `npx next build --webpack`: 0 CSS warnings across 28/28 routes).

## Dual-Audit Security, Authorization, PII & UI/UX Hardening Pass (2026-12-17)
- `lib/courseProfile.ts`, `lib/courseProfileStore.ts`, `app/api/course-files/route.ts`, `app/api/course-files/[token]/route.ts`: tightened course-to-round delimiter matching (`roundMatchesCourse`), added instructor course-scope ownership checks on `/api/course-files/[token]`, magic-byte validation + filename sanitization + `Content-Length` guard + rollback cleanup on failed upload writes, null-prototype strict store persistence serialized via async write mutex, and field-length caps.
- `app/(dashboard)/courses/*`, `app/(dashboard)/student/actions.ts`, `app/(dashboard)/students/[id]/page.tsx`, `app/(dashboard)/classroom/classroom-table.tsx`, `app/(dashboard)/grades/grades-client.tsx`: scoped `/courses` & `/courses/[slug]` to instructor assignments, stripped PII (`applicantCount`, internal `notes`, `uploadedBy`, phone fallback in `displayName`, and phone columns in instructor/grades entity reports), failed closed on instructor exam attempt filters, batched round reads (6 at a time), and aligned course totals with `computeWeightedTotal` (`lib/roundSettingsStore.ts` request deduplication).
- `lib/entityReportPdf.ts`, `components/ui/entity-report-menu.tsx`, `app/globals.css`, `components/layout/*`, `proxy.ts`, `app/student-portal/*`, `app/(dashboard)/admin/operations/*`, `app/(dashboard)/reports/reports-client.tsx`, `components/login-form.tsx`, `app/forgot-password/page.tsx`, `app/reset-password/page.tsx`: portaled `EntityReportMenu` to `document.body` with viewport clamping + `try/catch`, moved `.glass-panel`/`.field-dark` to `@layer components` with visible focus rings and Light Mode contrast parity, raised sidebar `z-[45]` + fixed `CommandPalette`/`isNavItemActive`/ARIA tabs, added RTL/Arabic + Light Mode fixes on Student Portal, auto-landscape & line-wrapped narrative notes + CSV control-char sanitization in `entityReportPdf.ts`, and added error handling across auth & student profile actions.
- `lib/courseProfile.test.ts`, `lib/entityReportPdf.test.ts`: added 13 regression tests (`npm test`: 69 suites / 597 tests green; `npx tsc --noEmit`: 0 errors; `npm run lint`: 0 errors, 0 warnings; `npx next build --webpack`: green across 28/28 routes).

## ESLint Zero-Warning Cleanup, Unit Tests & Production Build Green (2026-12-17)
- `app/(dashboard)/interviews/exam/exam-start-form.tsx`, `app/(dashboard)/profile/actions.ts`, `lib/appeal.test.ts`, `lib/courseConfigStore.ts`, `lib/noShowStatus.test.ts`: removed all 6 remaining unused-var lint warnings (`npm run lint`: 0 errors, 0 warnings).
- `lib/entityReportPdf.ts`, `lib/entityReportPdf.test.ts`, `lib/courseProfile.test.ts`: extracted `buildEntityReportCsvContent` and added 7 unit tests covering CSV report formatting, formula-injection neutralization, URL validation, and file-size formatting (`npm test`: 69 suites / 591 tests green; `npx next build --webpack` green across all 28/28 routes).

## Command Center Cockpit Overhaul — Login, Admin Tabs, Classroom/Grades/Interviews (2026-12-17)
- `app/login/page.tsx`, `components/login-form.tsx`: rebuilt `/login` into a split-screen High-Tech Command Center portal with telemetry showcase cards, Student Portal link, and icon-equipped password-toggle authentication terminal.
- `components/dashboard/admin-cockpit-tabs.tsx`, `app/(dashboard)/admin/page.tsx`: converted the 15-section vertical Admin Dashboard into a 5-tab animated Command Cockpit (`01 Overview`, `02 Rounds & Risk`, `03 Admissions & Staff`, `04 Exams & Certs`, `05 Demographics`).
- `app/(dashboard)/classroom/classroom-manager.tsx`, `app/(dashboard)/grades/grades-manager.tsx`, `app/(dashboard)/interviews/page.tsx`, `app/(dashboard)/admin/users/page.tsx`, `app/(dashboard)/admin/settings/page.tsx`, `app/(dashboard)/data-manager/page.tsx`, `app/(dashboard)/quizzes/page.tsx`, `app/(dashboard)/students/monitor/monitor-table.tsx`, `app/(dashboard)/instructor/page.tsx`, `app/(dashboard)/coordinator/page.tsx`, `app/(dashboard)/reports/reports-client.tsx`, `app/(dashboard)/interviews/exam/page.tsx`, `app/(dashboard)/interviews/schedule/page.tsx`, `app/(dashboard)/profile/page.tsx`, `app/student-portal/student-portal-client.tsx`, `app/forgot-password/page.tsx`, `app/reset-password/page.tsx`, `app/verify/page.tsx`, `app/(dashboard)/db-sync/page.tsx`, `app/(dashboard)/quizzes/new/page.tsx`, `app/(dashboard)/quizzes/[quizId]/page.tsx`, `app/(dashboard)/guide/page.tsx`: completed 100% High-Tech Command Center UI coverage across every dashboard, auth recovery, certificate verification, utility, and guide route (including blueprint grid + HUD telemetry cards on `forgot-password`, `reset-password`, `verify`, `db-sync`, `quizzes/new`, `quizzes/[quizId]`, and updated `guide` workflow step 6).

## Courses Directory, Editable Course Profiles & Entity-Level Reports (2026-12-17)
- `lib/entityReportPdf.ts`, `components/ui/entity-report-menu.tsx`: built reusable branded PDF (`jspdf` + `jspdf-autotable`) & formula-safe CSV/Excel entity report engine (`EntityReportMenu`).
- `lib/courseProfile.ts`, `lib/courseProfileStore.ts`, `app/api/course-files/route.ts`, `app/api/course-files/[token]/route.ts`: added editable Course Profile persistence (`./data/course-profiles.json`) and authenticated file upload/download/delete API (`./uploads/courses/`, 15 MB cap, safe extension allowlist, admin/system_admin write).
- `app/(dashboard)/courses/page.tsx`, `courses-client.tsx`, `actions.ts`, `app/(dashboard)/courses/[slug]/page.tsx`, `course-profile-client.tsx`, `components/layout/sidebar.tsx`: added Courses Directory (`/courses`) and dedicated Course Profile pages (`/courses/[slug]`) with editable course text/syllabus/guidelines, file & link resources, full list of every round run for that course, **Course Report (PDF/CSV)**, and per-round **Round Report (PDF/CSV)**.
- `app/(dashboard)/students/[id]/student-profile-client.tsx`, `app/(dashboard)/profile/profile-client.tsx`, `app/(dashboard)/classroom/classroom-table.tsx`, `app/(dashboard)/grades/grades-client.tsx`, `components/layout/header.tsx`, `command-palette.tsx`: wired dedicated `EntityReportMenu` (**Full Student Report**, **Profile Report**, and **Round Report**) directly onto Student Profiles, Staff/Ambassador Profiles, Classrooms, and Final Grades, and removed the generic top-header `PageReportButton`.

## High-Tech Command Center Redesign (2026-12-17)
- `app/globals.css`: rebuilt core design tokens for deep obsidian-carbon Dark Mode (`#05070c` / `#0b0f17`) and aerospace-white Light Mode (`#f1f4f9` / `#ffffff`) with `--telemetry` cyan accent, dual-layer blueprint `.bg-ambient-grid`, `.hud-brackets` corner-reticle frames, and `.mesh-alert` surfaces.
- `components/layout/command-palette.tsx`, `header.tsx`, `sidebar.tsx`, `dashboard-shell.tsx`: added global keyboard-driven `Ctrl+K` Command Palette (`CommandPalette`), upgraded Sidebar to a futuristic collapsible telemetry rail (`01 // COMMAND`..`05 // SYSTEM`, glowing vertical active beacon, `SYS ONLINE` badge), and layered crimson/cyan ambient lighting.
- `components/ui/bento-tile.tsx`, `stat-card.tsx`, `app/(dashboard)/admin/page.tsx`: added `.hud-brackets` telemetry frames to `BentoTile`, made `StatCard` theme-aware in both dark/light modes, and added a High-Tech Command Telemetry Hero with quick-launch actions on the Admin Dashboard.

## Modern Dynamic Shell, Live Operations Hub, Universal Page Reporting & Student Profiles (2026-12-17)
- `components/layout/sidebar.tsx`, `mobile-nav.tsx`, `header.tsx`, `dashboard-shell.tsx`, `app/globals.css`: reorganized navigation into logical workflow groups (`Command`, `Admissions`, `Training`, `Intelligence`, `System`) with spring-animated active pill (`layoutId`), live status pulse, ambient dot-grid canvas, and executive `@media print` report styles.
- `components/layout/page-report-button.tsx`: added universal **Report** button in the top header for `admin`/`system_admin` on every page — exports active page tables/summaries to formula-safe CSV/Excel, opens clean Print/PDF view, or jumps to `/reports`.
- `app/(dashboard)/admin/operations/page.tsx`, `operations-client.tsx`: created Admin/System Admin **Live Operations Hub** showing active classroom rounds, scheduled interview slots, exams awaiting manual review, active interview assignments, and searchable live activity feed.
- `app/(dashboard)/students/[id]/page.tsx`, `student-profile-client.tsx`, `app/(dashboard)/students/monitor/monitor-table.tsx`, `components/student/student-profile-modal.tsx`: created full dedicated **Student Profile** pages accessible by `system_admin`, `admin`, and `instructor` (scope & PII enforced) with overview, day-by-day attendance, tasks, grades, applications, exam attempts, certificates, and print/PDF export; linked from Student Directory and `StudentProfileModal`.

## UI/UX Polish Pass — Modern Dynamic Dark & Light Parity (2026-12-17)
- `app/(dashboard)/classroom/classroom-table.tsx`, `app/(dashboard)/grades/grades-client.tsx`, `app/(dashboard)/data-manager/data-manager-client.tsx`, `app/(dashboard)/students/monitor/monitor-table.tsx`: replaced hardcoded dark hex sticky cell/header backgrounds (`bg-[#0b0b0f]`/`bg-[#0d0d12]`/`bg-[#131318]`) with theme-aware `bg-[var(--panel-solid)]`; fixed Classroom sticky toolbar offset (`top-16 z-30`); added opaque sticky Student column + row hover polish + accurate filtered export count/disabled guard in Student Monitor; made Data Manager filter chips compact and widened `AddRecordModal` (`max-w-2xl`).
- `app/(dashboard)/data-manager/report-preview-modal.tsx`: widened `<Dialog>` to `max-w-4xl` and surfaced `report.subtitle`.
- `app/globals.css`: added Light Mode overrides for `.mesh-crimson`, `.mesh-ghost`, and `.text-gradient-blood`; removed sticky-jittering `translateX(4px)` on `.row-glow:hover`; refined scrollbar opacity, `.glass-panel` hover transitions, and `.btn-blood` elevation.
- `components/layout/sidebar.tsx`, `components/layout/header.tsx`: added missing `/interviews/exam`, `/students/monitor`, and `/reports` links for admins and `/instructor` overview for instructors; deduplicated `System Guide` icon (`HelpCircle`); formatted header role badges with `roleLabel(...)`.
- `app/(dashboard)/admin/settings/settings-client.tsx`: un-nested `Database ↔ Sheets Sync` into a sibling card below `Environment Settings` and added `catch` error handling to all sync actions.
- `app/(dashboard)/interviews/page.tsx`, `app/(dashboard)/quizzes/page.tsx`, `app/student-portal/student-portal-client.tsx`: replaced malformed inline SVGs with `lucide-react` (`CalendarClock`, `Plus`) and fixed oversized Student Portal consent checkbox.

## Final Polish Pass 5 — Zero Critical / Zero High / Zero Medium (2026-12-17)
- `lib/roundData.ts`, `app/(dashboard)/grades/grades-client.tsx`: exposed 3-state `status` (`Pass` / `Active` / `Disqualified`) on `StudentGrade` so `/grades` no longer labels Active/ungraded students as `"Succeeded"`.
- `lib/certificateStore.ts`: guarded `idx >= 1` and applied `asSheetText` in `revokeCertificate`.
- `app/(dashboard)/student/actions.ts`, `components/student/student-profile-modal.tsx`: added `Form_Responses_1` `Final Status` fallback and round-scoped certificates in `getStudentCareerAction`; fixed `"not present"` and `"unclaimed"` tone/missing highlights in `StudentProfileModal`.
- `app/(dashboard)/interviews/exam/exam-start-form.tsx`, `lib/studentPortalData.ts`: made Exam Start Form duration read-only (reflecting authoritative quiz/binding duration); passed `universities`/`faculties` arrays in `appointmentsForStudent`.

## Final High-Issue Cleanup Pass 4 (2026-12-17)
- `app/(dashboard)/interviews/page.tsx`, `round-allocator.tsx`, `interviews/actions.ts`: normalized course names in server-side instructor scope filter, skipped blanked `[]` rows in `RoundAllocator`, validated `rowNumber >= 2` + `asSheetText` in `updateInterviewStatusAction`.
- `app/(dashboard)/classroom/actions.ts`, `membership-actions.ts`, `lib/googleSheets.ts`: scrubbed `email`/`nationalId` for non-admins in `getRoundDataAction`; added formula & leading-zero protection to `allocateToRound` and `transferRoundMemberAction`.
- `app/(dashboard)/grades/actions.ts`, `interviews/exam/actions.ts`: re-evaluated full 5-gate `getStudentStatus` under custom finalize weights (preventing auto-pass on blank quiz); persisted submitted `text`/`values`/`chosenIndex` alongside `result.graded` in `ExamAttempts` for manual review.
- `app/(dashboard)/student/actions.ts`, `students/monitor/page.tsx`, `students/monitor/actions.ts`, `lib/studentPortalData.ts`, `lib/activityLogStore.ts`: migrated `student/actions.ts` to `A:ZZ` + header-indexed reads + `RoundSettings`; added `Form_Responses_1` `Final Status` fallback and `RoundSettings` to Student Monitor & Student Portal; always export `Present Days`; switched `activityLogStore` to Sheets-first.

## Security, PII, Exam Kiosk & Logic Hardening Pass 3 (2026-12-17)
- `app/(dashboard)/interviews/page.tsx`, `app/(dashboard)/data-manager/tab-loader.tsx`, `app/(dashboard)/classroom/page.tsx`: scrubbed PII & out-of-scope rows from non-admin `/interviews` RSC payload; redacted `SystemUsers` credential/token/ID columns in Data Manager (`A:ZZ`); scrubbed `email`/`nationalId` on `/classroom` for non-admins.
- `lib/roundSettingsStore.ts`, `lib/certificateStore.ts`, `lib/examAttemptStore.ts`, `lib/courseQuizStore.ts`, `lib/interviewAssignments.ts`: read Sheets-first (authoritative dual-write store) with DB fallback so partial/unmigrated DBs never shadow pre-existing Sheets records.
- `app/(dashboard)/interviews/exam/actions.ts`, `exam-kiosk.tsx`, `app/(dashboard)/interviews/actions.ts`: wired `CourseQuizzes` bindings/overrides (`questionIds`, `durationOverride`, `passMarkOverride`), added `code_completion` blank inputs, fixed `"Pending Review"` verdict when `needsReview` is true, and removed dead legacy `startExamAttemptAction`.
- `lib/roundData.ts`, `classroom-table.tsx`, `lib/studentPortalData.ts`, `grades/actions.ts`, `classroom/actions.ts`, `students/monitor/page.tsx`, `monitor-table.tsx`, `lib/studentCareer.ts`: fixed header-indexed Day/Task reads, prevented premature `minTotal` disqualification when quiz/project are blank, removed hidden `minTotal = 5` floor in `finalizeCourseSync`, scoped `kickStudentFromRoundAction` to `activeRound`, fixed `toggleStaffForRound` cache mutation, computed enrollment status & filtered Excel export in Student Monitor, deduplicated `buildStudentCareers` by canonical identity.
- `admin/users/actions.ts`, `lib/googleSheets.ts`, `lib/dataManagerTabs.ts`, `data-manager-client.tsx`, `student-portal-client.tsx`: cleared `ResetToken` on admin password change, added `activitylog`/`interviewslots` to `SYSTEM_TAB_KEYS`, hid `Actions` column on read-only Data Manager tabs, fixed consent error message on Student Portal.

## Security, Data-Integrity & Business-Logic Hardening Pass 2 (2026-12-17)
- `app/(dashboard)/profile/actions.ts`, `lib/auth.ts`, `app/forgot-password/actions.ts`, `app/reset-password/actions.ts`, `app/reset-password/page.tsx`, `app/(dashboard)/admin/users/actions.ts`: scoped `updateOwnProfileAction` to `G:I` only; cleared reset tokens on password change; added JWT `pwFingerprint` revocation + 7-day `maxAge` + fail-closed Sheets auth; hashed reset tokens with SHA-256 + fail-closed expiry parsing; added role/password validation & last-`system_admin` delete/demote guards.
- `app/(dashboard)/grades/actions.ts`, `lib/finalizedRounds.ts`, `app/(dashboard)/data-manager/actions.ts`, `app/(dashboard)/interviews/actions.ts`, `app/(dashboard)/classroom/actions.ts`: recomputed `finalizeCourseSync` server-side via `buildGradeRoundData` + `RoundSettings` scoped to `Round === activeRound`; fixed `getRoundGradesAction` to load `RoundSettings`; prevented 5-min negative caching of `FinalizedRounds` errors; added `isRoundFinalized`/`isSystemTab` guards across Data Manager, `allocateToRoundAction`, Classroom structure/staff actions, and Grades; fixed case-insensitive phone lookup in `syncQuizGradesAction`.
- `lib/googleSheets.ts`, `lib/excelExport.ts`, `lib/courseConfigStore.ts`, `lib/quizBankStore.ts`, `app/(dashboard)/interviews/schedule-actions.ts`, `lib/db.ts`: added formula escaping to `addSheetRow` & `excelExport.ts` + preserved leading-zero phones & 14-digit IDs as strings; fixed 8-col insert & `CreatedAt` overwrite in `courseConfigStore.ts`; preserved `pointsOverrides` in `quizBankStore.ts`; fixed `saveInterviewSlotAction` edit duplication & per-course/round overlap check; persisted LokiJS singleton on `globalThis` + `.tmp` cleanup.
- `app/(dashboard)/classroom/classroom-table.tsx`, `lib/roundData.ts`, `lib/studentPortalData.ts`, `app/(dashboard)/quizzes/[quizId]/binding-tab.tsx`, `app/(dashboard)/interviews/page.tsx`, `app/(dashboard)/quizzes/page.tsx`, `app/(dashboard)/data-manager/data-manager-client.tsx`: fixed `presentDays` count in `ClassroomTable`; used `isTaskMissing` in `buildGradeRoundData`; widened `studentPortalData` to `A:ZZ` + excluded `Task N Source` + passed `total` to `getStudentStatus`; preserved `questionIds`/`categoryWeights` in `BindingTab`; removed dead header buttons; hid `+ Add New Record` on read-only tabs & fixed sticky toolbar `top-16`.

## Security, Data-Integrity & UI Remodel Hardening Pass (2026-12-17)
- `.gitignore`: ignored `data/` and `*.db.json` (run `git rm --cached data/iti.db.json` to untrack committed snapshot).
- `lib/db.ts`, `lib/users.ts`, `lib/auth.ts`, `lib/session.ts`: atomic DB writes (`tmp` + `renameSync`), fixed camelCase unique index names (`attemptId`/`certificateId`), fixed `upsertActivityLogInDb` & `findAndRemove` deletes, encrypted National IDs at rest in DB, removed hardcoded `admin123` fallback, fixed auth DB/Sheets split-brain, added 5-min JWT revalidation & revocation check.
- `lib/courseQuizStore.ts`, `lib/interviewAssignments.ts`, `lib/db/migrate.ts`, `proxy.ts`, `app/api/cron/sync/route.ts`: fixed `categoryWeights` DB read crash, fixed assignment deletion by ID across DB+Sheets, fixed Sheets-direct assignment migration, unblocked `/api/cron/sync` with `timingSafeEqual` + in-flight mutex, gated `/db-sync` & `/students/monitor` in `proxy.ts`.
- `lib/studentAuth.ts`, `lib/studentAuth.test.ts`, `app/student-portal/actions.ts`: fixed Student Portal phone-check bypass & `+20` normalization, fixed logout cookie `path: "/student-portal"`.
- `app/api/stream/route.ts`, `lib/emitter.ts`, `components/login-form.tsx`, `next.config.ts`, `lib/sheetsWriteQueue.ts`: authenticated & round-scoped `/api/stream`, global production emitter, safe `callbackUrl` check, dev-only tunnel origins + security headers, serialized `persistLedger` with unique `.tmp` filenames.
- `app/(dashboard)/classroom/page.tsx`, `classroom/actions.ts`, `classroom/membership-actions.ts`, `data-manager/actions.ts`, `interviews/actions.ts`, `grades/actions.ts`, `student/certificateActions.ts`, `lib/googleSheets.ts`, `lib/validators.ts`, `lib/roundData.ts`, `lib/classroomStructure.ts`, `lib/studentReports.ts`: fixed `/classroom` Server Component `onChange` crash + restored `assignedRounds` scoping & `searchParams`; fixed Data Manager `tab.sheetId` & header delete guard; added column allowlist + `isSystemTab`/`isRoundFinalized` guards; fixed interview eligibility `faculty`/`college` lookup; unified `"Pass"` status & `A:ZZ` reads; fixed `updateSheetRow` past col 26; formula-escaped `asSheetText`; excluded `Task N Source` from task counts.
- `app/(dashboard)/interviews/exam/actions.ts`, `exam-kiosk.tsx`, `students/monitor/page.tsx`, `lib/studentCareer.ts`, `lib/xlsxReader.ts`, `lib/notifications/dispatch.ts`: fixed Exam Kiosk split-brain + randomization + screen-change tracker + auto-submit loop; gated `/students/monitor` to admins + populated `finalizedNames` + prevented PII `displayName` fallback; added ZIP bomb / column-ref DoS caps in `xlsxReader.ts`; HTML-escaped email notifications.
- `app/globals.css`, `components/layout/sidebar.tsx`, `mobile-nav.tsx`, `dashboard-shell.tsx`, `components/ui/dialog.tsx`, `button.tsx`, `eslint.config.mjs`: restored legacy button/motion CSS classes, fixed `Sidebar` mobile hide + `useSyncExternalStore` hydration + `name` prop, portaled `MobileNav` & `Dialog` to `document.body`, fixed `itiAccent` typo, ignored `.next-verify`/`graphify-out`/`.opencode` in ESLint.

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
## 2026-12-25 — Admin users filters/report + guide refresh + avatar-save fix

- `app/(dashboard)/admin/users/users-client.tsx`: added search, role filter, "Hide test accounts" toggle, filtered-count label, Users Report (PDF/CSV via `EntityReportMenu`) respecting current filters; drag-reorder disabled while filtered/sorted to avoid mismatched ordering.
- `app/(dashboard)/admin/users/actions.ts`: `updateUserAction` preserves latest avatar token from DB before save (avatar owned by `/api/avatar`) to prevent stale form save from wiping a just-uploaded photo.
- `app/api/avatar/route.ts`: returns `token` in upload success response; `lib/avatars.ts` revalidates `/admin/users`, `/profile`, `/admin/live-board` and `users` tag after avatar write.
- `app/(dashboard)/guide/page.tsx`: fully refreshed guide (DB-primary/Sheets backup wording, Live Board/manual tasks, Announcements/Chat/archive rules, Activity Logs, Users report mention, current role scopes/workflow).
- Verification: `npm test` 72/650 green; `npx tsc --noEmit` clean; eslint clean on touched files; `NODE_OPTIONS='--max-old-space-size=4096' npx next build --webpack` green (Next 16.3.5 webpack; existing CSS `has-text` warning only). No browser click-through run.

## 2026-12-25 — Follow-up: hide-test persistence + avatar-reset/save + live-board links

- `app/(dashboard)/admin/users/users-client.tsx`, `app/(dashboard)/admin/users/page.tsx`: "Hide test accounts" now persists across refresh via URL `?hideTest=1` (Suspense-wrapped client component).
- `app/(dashboard)/admin/live-board/live-board-client.tsx`: added same "Hide test accounts" filter on People tab (URL-persisted) + filtered count.
- `app/(dashboard)/admin/users/actions.ts`: fixed follow-up avatar bug — Save now preserves DB avatar even when explicitly removed (empty string), preventing reset-photo-then-save from restoring stale photo.
- `app/(dashboard)/admin/live-board/live-board-client.tsx`: profile links encode dots (`%2E`) and use `prefetch={false}` to avoid `.local` email path misroute/download behavior.
- Review/verification: `npx tsc --noEmit` clean; eslint clean on touched files; `npm test` 72/650 green.
## 2026-12-25 — Review fixes (chat/announcements/unread-counts)

- `app/(dashboard)/chat/actions.ts`: `markChatReadAction` now verifies channel access; `startDmAction` rate-limited and validates target exists in SystemUsers (blocks self-DM).
- `app/(dashboard)/announcements/actions.ts`: `markAnnouncementReadAction` now verifies announcement visibility.
- `lib/chatStore.ts`: added `getChannelForUser` (lightweight access check), no-op guard in `ensureDerivedChannels` (skip DB save/invalidate when unchanged), and precomputed course-access context to avoid per-channel refetch.
- `app/api/unread-counts/route.ts`: direct browser HTML view also returned for 401 (consistency).
- Verification: `npx tsc --noEmit` clean; eslint clean (touched); `npm test` 72/650 green.

## 2026-12-25 — Chat profile pics, members popup, read ticks, custom-group member management

- `app/(dashboard)/chat/page.tsx`: passes user avatars, selected-channel member details, and channel read entries to chat client.
- `app/(dashboard)/chat/chat-client.tsx`: shows sender profile photo/initial in messages; clicking channel title opens details popup with members; custom groups show admin/system_admin member/role management (add/remove) with save action; WhatsApp-style message ticks on own messages (✓ sent, ✓✓ read by some, blue ✓✓ read by all/other member, based on ChatReads).
- `lib/chatStore.ts`: added `getChannelReads`, `getChannelMembersForDisplay`, `updateCustomGroupMembers`; SafeUser includes avatar for member resolution.
- `app/(dashboard)/chat/actions.ts`: added `updateCustomGroupMembersAction` (admin/system_admin, rate-limited).
- `lib/chat.ts`: added `computeReadReceipt` pure helper.
- `lib/chat.test.ts`: tests for chat helpers and read-receipt logic.
- `app/(dashboard)/db-sync/actions.ts` + `db-sync-panel.tsx`: system_admin "Download DB backup (JSON)" export (DB-only backup risk mitigation).
- `lib/announcements.test.ts`: pure visibility/expiry/normalization tests.
- Verification: `npx tsc --noEmit` clean; eslint clean (touched); `npm test` 74/662 green; smoke: `/login` 200, `/chat` 307 redirect, `/api/unread-counts` browser HTML 200.
## 2026-12-25 - Review fixes
- proxy.ts: return 401/403 JSON for unauthenticated/forbidden API requests; keep page redirects.
- chat/page.tsx: removed duplicate markChannelDelivered (store handles it).
- app/api/cron/sync/route.ts: basename-only backup file in response; webhook timeout 15s.
- admin/settings/actions.ts: block restart in production unless ALLOW_SETTINGS_RESTART=true.
- student/certificateActions.ts: log issue/revoke certificate.
- admin/users/actions.ts: log reorder users.
- AGENTS.md: instructor home corrected to /instructor.
- Validation: lint + tsc + tests (75/665) green.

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

- 2026-12-27 (Codex): Dynamic staff access + admission/site settings + scoped reports + staff mobile API foundation. Added additive permission catalog (lib/permissions.ts) and DB role definitions (ole_definitions) with system-admin /admin/roles management UI; SystemUsers extended with CustomRoleCode/CustomPermissionsJSON (A:O) and session/JWT carries resolved permissions. Added per-course advisory AdmissionSettings (Courses AdmissionJSON, col I) and site settings singleton (SiteSettings tab / site_settings DB). Interview eligibility uses per-course/site-default advisory policy; no Google-Form block, no duplicate-NID block. Reports page supports scoped permission-based access (assigned rounds for non-admins) and export gating; export audit includes structured metadata. Added staff-only bearer-token mobile API (/api/mobile/auth/login|logout, /api/mobile/me|rounds|announcements) with hashed revocable tokens, rate limit, standard errors. Validation: lint+tsc+test green (83 files, 719 tests); build not run (active node processes/.next risk).
- 2026-12-28 (Codex): Fixed residual risks: throttled/non-blocking mobile token lastUsedAt persistence, restart-survivable best-effort rate-limit persistence in LokiJS, faster JWT permission propagation (30s), permission-aware sidebar filtering for gated links, plus cron backup redaction and role-assignment cache invalidation hardening.
- 2026-12-29 (Codex): Hardened remaining review items: permission-aware sidebar fallback uses loaded-session semantics; rate-limit counters eagerly load with async ensure hook for mobile routes; added mobile token list/revoke and scoped tasks endpoints + auth-guard tests; documented TRUST_PROXY config.
- 2026-12-29 (Codex): Fixed DB/Sheets sync for Google Form intake: cron and sync job now pull Sheets-source Form_Responses_1 + round tabs into DB before DB->Sheets backup; push continues to skip overwriting Sheets-source tabs.
