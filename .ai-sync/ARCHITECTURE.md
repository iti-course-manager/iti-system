# ARCHITECTURE.md — ITI Course Manager

> **SINGLE SOURCE OF TRUTH for system architecture.** Read this before writing
> any code. The other two `.ai-sync` files (`ACTIVE_STATE.md`, `CHANGELOG.md`)
> track *when* things change; this file tracks *what the system is*.
> Maintainers: every agent that finishes a task touching a section below MUST
> update that section in the same task. Do not let this file drift from reality.

_Last verified against the working tree: 2026-12-19._
_Forward-looking changes (not yet shipped) live in `docs/spec-implementation-plan.md`._

---

## 1. Purpose

Internal staff platform for ITI (Information Technology Institute) short-course
program management: applicant intake/interview triage, classroom attendance +
grading, finalization with weighted totals, and read-only grade publication.
Staff roles are `system_admin`, `admin`, `instructor`, `coordinator`. Students
have **separate portal accounts** (National ID + phone verified against existing
registration, HMAC httpOnly cookie) to view their own status, results, grades,
and appointment dates — staff manage everything else on their behalf.

## 2. Tech stack

| Layer         | Choice |
|---------------|--------|
| Framework     | Next.js 16.3.5 (App Router, React 19, Server Components + Server Actions) |
| Auth          | next-auth v4 credentials provider, JWT sessions (email + bcryptjs hash, `_local` test accounts) |
| Database      | **Env-gated:** `DATA_BACKEND=lokijs` (default) keeps **embedded LokiJS** (`./data/iti.db.json`, `DB_PATH` env) as live source of truth; `DATA_BACKEND=postgres` routes through **Drizzle/Postgres** (`lib/server/db/*`, `collection_documents` bridge). Either way: DB-first reads/writes (incl. registration `applicants` + round `enrollments` rows and `course_configs`), queued Sheets writes refresh DB tabs on completion. **Google Sheets via `googleapis`** is the backup (ingest `Form_Responses_1`/round tabs only; never overwritten from DB): Push DB→Sheets overwrites backup tabs (manual button + 2:00 AM cron), Pull Sheets→DB restores. Password-reset mail via nodemailer |
| Styling       | Tailwind CSS v4 (`@import "tailwindcss"` + `@theme inline` tokens in `app/globals.css`), dark glassmorphism, framer-motion for animation |
| Charts        | recharts (admin analytics) + server-rendered bar/sparkline sections |
| PDF           | jspdf + jspdf-autotable (data-manager reports) |
| Tests         | vitest (`npm test`), 72 suites under `lib/`/`app/`, pure-function testing philosophy |
| Lint/Types    | eslint 9 (`eslint-config-next`), TypeScript strict |

### Commands

```bash
npm run dev        # dev server :3000 (npm run tunnel exposes via localtunnel)
npm test           # vitest run (all suites)
npx vitest run lib/foo.test.ts   # single suite
npm run lint       # eslint
npx tsc --noEmit   # types
# PRODUCTION BUILD (mandatory form):
NODE_OPTIONS='--max-old-space-size=4096' npx next build --webpack
```

**Build gotcha:** the Turbopack production build panics on this machine
(`AssetContent::file was canceled`) — always use `--webpack` and the 4 GB
`NODE_OPTIONS` bump (plain builds OOM). A running `next dev` holds a lock on
`.next/` and makes production builds fail with `EBUSY` — stop the dev server
first.

## 3. Directory map

```
app/
  page.tsx                  # role → home redirect (lib/auth.ts homePathForRole)
  login/ forgot-password/ reset-password/   # auth surface (public)
  exam-kiosk/               # standalone public exam-taking route authenticated solely by signed examToken (no staff shell/session)
  (dashboard)/              # gated shell; proxy.ts (middleware) + layout re-checks
    admin/                  # admin dashboard (analytics; chart suite)
      operations/           # admin/system_admin live operations hub (active rounds, interview slots, pending exam reviews, activity feed)
      users/                # system_admin-only user CRUD + [email] unified dual-identity Staff/Student profile + report
      settings/             # system_admin-only .env.local editor + DB ↔ Sheets sync
    courses/
      page.tsx              # courses directory (admin/system_admin/instructor)
      [slug]/               # editable course profile (text/syllabus/files/links + all rounds + Course & Round reports)
    students/
      monitor/              # admin/system_admin student directory + Excel export
      [id]/                 # full dedicated student profile (system_admin/admin/instructor, scope & PII enforced)
    coordinator/            # coordinator dashboard (scoped read)
    instructor/             # instructor dashboard (own assignments only)
    interviews/             # applicant triage + round allocation + assignments
      exam/                 # exam kiosk: launch form + supervised kiosk (screen-change detection, signed token, server grading)
      schedule/             # round slot creation + capacity + fill-rate tracking
    quizzes/                # question bank UI: list, new, editor (definition/questions/sections/binding/variants tabs)
    classroom/              # attendance/grade grid, settings per round, kick, membership add/remove/transfer
    grades/                 # finalized rounds read-only + finalize action
    data-manager/           # raw sheet editor + advanced tools (see §7)
    profile/                # self-service name/phone/ID/avatar/password/theme
    student/                # actions only (no route page) — student 360° career modal backend
    students/monitor/       # staff student 360° monitor across all rounds (attendance, grades, status, Excel export)
    student-portal/         # student auth + own data view (National ID + phone verified), Arabic + RTL
    (dashboard)/reports/    # admin/system_admin only — acceptance rates + performance breakdown, Excel export
  api/
    auth/[...nextauth]      # next-auth handlers
    avatar/ + avatar/[token]# upload (POST, auth) / serve (GET, auth)
    sheets-jobs/            # write-queue job status polling
    queue-summary/          # jobs summary chip (failed/queued counts)
    search/                 # global search API (role-scoped, phones admins-only)
    stream/                 # SSE (lib/emitter.ts): sync-update + dashboard-update events
components/
  layout/                   # dashboard-shell, sidebar, header, mobile-nav, global-search, page-transition
  ui/                       # stat-card, motion-card, bento-tile, user-avatar, count-up, empty-state, table-skeleton, chart-tooltip
  dashboard/                # dashboard-sections.tsx (server-safe), registration-trends, sync-health-chip, export-snapshot-button, dashboard-live-refresh
  project-sync/             # shared ProjectGradeSyncPanel (classroom + admin)
  student/                  # student-profile-modal (StudentNameButton) — opens 360° career view
  login-form.tsx, auth/session-provider.tsx
lib/                        # all business logic; server-only modules import googleapis/fs/bcrypt
proxy.ts                    # middleware: gates non-public routes to /login, /admin/* for non-admins
types/next-auth.d.ts        # session augmentation (role, assignedRounds, name)
```

Each feature folder is self-contained: `page.tsx` (server: session gate + data
load) + `actions.ts` (`"use server"`) + client `*.tsx` components. Shared
branding lives in `components/layout/`.

## 4. Google Sheets data model (the database)

Two spreadsheets, both resolved per-call from env:

- **Main file** — `MAIN_SPREADSHEET_ID` (`lib/googleSheets.ts`): real applicant data.
- **Settings file** — `SETTINGS_SPREADSHEET_ID` (required; **never fall back to
  MAIN**): operational metadata. `getSettingsSpreadsheetId()` resolves it.

### Main file tabs

| Tab | Shape | Notes |
|-----|-------|-------|
| `Form_Responses_1` | Google Form responses (created by the form itself) | Applicant master. Key columns resolved **by header name at runtime** (case-insensitive `includes`): course/track → fallback positional `9`; contact headers: `email`, `id|national` matched when present, phone is positional `5` (legacy). Positional mapper (allocator): timestamp `row[0]`, name `row[3]\|\|row[2]`, phone `row[5]`, university `row[6]`, faculty `row[7]`, course `row[9]`. Computed columns **auto-created on demand** by writing header + column values: `Interview`, `Round`, `Final Status`. Sheet row = `index + 2`. |
| Round tabs (one per classroom round) | copied applicant rows + `Day N` / `Task N` columns + `Project` + `Quiz` + `Bonus` + `Total` (appended at finalize) | **Tab titles are foreign keys** (assignedRounds round lists, `Round` column values, assignment scope). NEVER rename a live round tab. |

### Settings file tabs

| Tab | Shape | Notes |
|-----|-------|-------|
| `SystemUsers` | `A:M`: Email, PasswordHash, Role, **D/E/F headers are blank**, Name, Phone, NationalId, Avatar, Theme, AnimationsEnabled, AccentColor | Email is the immutable identity key (login, JWT id, assignment matching). D = AssignedRounds, E = ResetToken, F = TokenExpiry — read **positionally** (`lib/users.ts` `row[3..5]`), because their header cells were never filled; do not reorder them. Header migration only touches 6–12. Avatars store a file token served by `GET /api/avatar/[token]`. K/L/M per-user appearance (`lib/appearance.ts`). Test accounts (any `@iti.local`; the 4 defaults `admin\|system\|instructor\|coordinator@iti.local` are seeded only on first bootstrap with default password `1234`, deletable/replaceable by system_admin) skip profile requirements (`isTestAccount`). Built-in role permissions are editable by system_admin except for `system_admin` itself (role-definition overrides in `lib/permissions.ts`/`lib/roleStore.ts`). |
| `InterviewAssignments` | Id, Course, StartDate, EndDate, University, Faculty, Instructors (comma emails), CreatedBy, CreatedAt | Empty university/faculty = "all". Auto-created on first read. Course names stored **normalized** (`lib/normalizeCourse.ts`). |
| `FinalizedRounds` | Round, FinalizedAt, FinalizedBy, WeightsJSON | Auto-created on first finalize. WeightsJSON is the frozen `GradeWeights` snapshot used for all post-finalize math. Re-finalize refreshes the row; unfinalize deletes it. |
| `ActivityLog` | Timestamp, ActorEmail, Type, Round, Course, Detail | Append-only audit feed written by `lib/activityLogStore.ts` (self-healing: creates tab if missing). Action types: `finalize`, `unfinalize`, `allocate`, `kick`, `interview-status`, `member-add`, `member-remove`, `member-transfer`. No PII beyond names — no phones. Read via `getRecentActivity(n)`. |
| `RoundSettings` | `Round, UpdatedAt, UpdatedBy, SettingsJSON` — **one JSON blob per round, not one column per setting** | Per-round classroom rules (`lib/roundSettings.ts` pure + `roundSettingsStore.ts` server IO). `SettingsJSON` keys: `taskMode, taskMax, maxAbsences, maxMissedTasks, quizMax, quizMin, projectMax, projectMin, minTotal`. Missing row/key = `DEFAULT_ROUND_SETTINGS` (numeric tasks, taskMax 10, ≥2 absences or ≥3 missed tasks disqualify, quiz 0–30 with pass ≥10, project 0–100, no project gate). Unexpanded `SettingsJSON` keys default rather than error. |
| `Courses` | `Course, DisplayName, InterviewRequired, Active, CreatedAt, UpdatedAt` | Course configuration — `InterviewRequired` is TRUE/FALSE text. Auto-created via `courseConfigStore.ts`. |
| `QuizDefinitions` | `QuizId, Title, Description, DurationMinutes, TotalMarks, PassMark, Randomize, CategoryConfigJSON, Version, Status, CreatedBy, CreatedAt, UpdatedAt` | Quiz definition — `Status`: draft/active/archived. `CategoryConfigJSON`: `[{ name, questionCount, weight }]`. |
| `QuizSections` | `SectionId, QuizId, SectionLabel, Type, Weight, QuestionCount, Order` | Section within a quiz — `Type`: mcq/code_completion/output_trace/essay/practical. `Weight`: share of TotalMarks. |
| `QuizQuestions` | `QuestionId, CourseId, SectionId, Type, Category, Text, OptionsJSON, BlanksJSON, CorrectOptionIndex, ExpectedAnswerJSON, Points, Active, CreatedAt, UpdatedAt` | Course-owned question bank — `Type`: mcq_single/code_completion/output_trace/essay/practical. Correct answer never leaves server. |
| `QuizVariants` | `VariantId, QuizId, VariantLabel, QuestionSelectionJSON, isActive, CreatedAt, UpdatedAt` | Model A/B/C/D per quiz — `QuestionSelectionJSON`: `[{ questionId, pointsOverride? }]`. Each student gets one variant. |
| `CourseQuizzes` | `Course, QuizId, QuestionSelectionJSON, CategoryWeightsJSON, PassMarkOverride, DurationOverride, Active, CreatedAt, UpdatedAt` | Assembles a quiz from course-owned bank — `QuestionSelectionJSON` blank = all active questions. |
| `ExamAttempts` | `AttemptId, QuizId, Version, Course, Round, ApplicantName, Phone, NationalId, Mode, Status, StartedAt, DeadlineAt, SubmittedAt, Score, MaxScore, PassMark, Passed, GradedBy, GradedAt, Notes, AnswersJSON` | One row per submitted attempt — `Mode`: auto/manual. `Status`: submitted/graded/expired/void. `AnswersJSON`: `[{ questionId, chosenIndex, pointsAwarded }]`. |
| `Certificates` | `CertificateId, NationalId, StudentName, Course, Round, Total, Result, IssuedAt, IssuedBy, Status, TemplateVersion` | `Status`: issued/revoked. Issued only after finalized round with Pass. |

> There is **no `Settings` tab**. Global display settings come from
> `DEFAULT_SETTINGS` / `RoundSettings`; environment settings come from
> `.env.local` via the `/admin/settings` editor (`lib/envSettings.ts`).

### Storage conventions

- Reads: `FORMATTED_VALUE` returns display strings; leading `'` text-markers are
  stripped on read and **re-added on write** (`addSheetRow`/`asSheetText`) so
  `010…` phone numbers and 14-digit IDs survive as text.
- Row deletion is `deleteDimension` **0-based** — sheet row N → `startIndex: N-1`
  (classroom kick once deleted the row *below* its target).
- All big writes go through `lib/sheetsWriteQueue.ts` — FIFO queue honoring
  ~50 writes/min quota; jobs report status via `api/sheets-jobs`; failures must
  be re-run manually from the UI (sync-health chip / queue summary).
- Caching: module-level TTL caches + React `cache()` throughout `lib/`. **Every
  writer MUST call its matching invalidator** (`invalidateTabCache`,
  `invalidateUsersCache`, `invalidateRoundSettingsCache`, …) or the UI serves
  stale data after mutations. See `lib/cacheInvalidation.test.ts`.

## 5. Auth & roles

- Roles (strictly ordered): `system_admin` > `admin` > `instructor` > `coordinator`.
- Homes: admins → `/admin`, instructors → `/classroom`→`/instructor` dashboard,
  coordinators → `/coordinator`. `app/page.tsx` + `proxy.ts` enforce routing;
  each `page.tsx` re-checks `getRequiredSession()` (never trust the UI).
- Session (`lib/auth.ts`, JWT): `email`, `role`, `assignedRounds`, `name`.
  Profile edits (own or admin-for-other) trigger the JWT `trigger === "update"`
  branch → re-reads the sheet → `useSession().update()` client-side; no
  re-login needed.
- **Server-action role matrix** (enforce in the action): admins pass through on routine reads/writes; classroom structure mutations (`addRoundColumnAction`, `removeRoundColumnAction`, `deleteRoundAction`, `disqualifyStudentInRoundAction`, `upsertRoundSettingsAction`, `setTaskIntegrityFlagAction`, `generateStructureAction`, `toggleStaffForRound`), `/interviews` allocation, `/admin/users`, and `/admin/settings` are `system_admin`-only; instructors scope-checked against their `assignedRounds` via server-side row reads; coordinators denied sensitive writes and student contact PII.
- `/profile` self-service may only write: name, phone, nationalId, avatar,
  password, appearance. Role, assignedRounds, and email are **unwritable**
  there (privilege-escalation guard).

## 6. Business logic — single implementations

Fix bugs in the canonical module; never fork the logic into a copy.

| Concern | Canonical module | Rules |
|---------|------------------|-------|
| Pass/Disqualify status | `lib/classroomStatus.ts` | Disqualified at ≥ `maxAbsences` absences OR ≥ `maxMissedTasks` missed tasks (empty or `"0"`; Project/Quiz/Bonus never count as tasks) OR graded quiz < `quizMin` OR graded project < `projectMin` OR `effectiveTotal < minTotal` (when the gate > 0). Pass needs ≤1 absence, ≤2 missed, and all enabled grade gates met. `computeEffectiveTotal` is the single helper deciding whether Total is graded vs pending across classroom/round/monitor/student/dashboard. **No auto-pass anywhere** — an interview-only Pass grants course entry, not round status. |
| Grade math | `lib/grading.ts` `computeWeightedTotal` | `presentDays×attendanceWeight + taskSum×tasksMultiplier + project×projectMultiplier + quiz×quizMultiplier + bonus×bonusMultiplier`, rounded to 2 decimals. Same function used by the finalize writer and every read-back so screen and sheet can never disagree. Weights validated by `validateWeights` (each 0–100). |
| Finalize lifecycle | `app/(dashboard)/grades/actions.ts` | Modal weights → one merged `values.batchUpdate` (staff-revoke + `Final Status` + `Total`) → `sortRange` desc by `Total` → `FinalizedRounds` row → activity log entry → SSE `dashboard-update`. Finalized rounds vanish from Classrooms for everyone (list filter + URL guard + data-action guard) and render read-only in Grades with stored-weight totals. Unfinalize clears statuses + tracking row; staff access stays revoked (one-way by design). |
| Round settings | `lib/roundSettings.ts` (pure) + `roundSettingsStore.ts` (IO) | Per-round overrides; defaults preserve legacy values exactly. |
| Interviews filter | `lib/interviewFilter.ts` | THE ONLY filter implementation: fuzzy course/uni match, AR/EN faculty aliases, DD/MM/YYYY dates, fail-open on unparseable timestamps. UI filtering AND server scope checks import it. Verdict vocabulary (`round-allocator.tsx`): `Pass` / `Waitlist` / `Reject` / empty = pending. |
| Applicant FUZZY course | `lib/normalizeCourse.ts` + `lib/canonicalNames.ts` | Course options normalized before matching/assignment creation. |
| Egyptian validators | `lib/validators.ts` | 14-digit structural National ID (century 2/3, real calendar date, official governorate set; **check digit deliberately NOT enforced** — no reliable public formula). Mobile `01[0125]xxxxxxxx` + `+20`/spacing normalization (`normalizeEgyptianPhone`). |
| Project grade sync | `lib/projectGradeSync.ts` + `syncProjectGradesAction` | External Evaluation Form sheet: col B phone, col M Total. Unmatched phones reported, never silently dropped. |
| Quiz grade sync | `lib/quizScore.ts` + `lib/quizGradeSync.ts` | External Google Form Quiz sheet ("Form Responses 1" tab): scores like `"15 / 20"`, phone matched with the same normalization; writes back to round tabs. |
| Student 360° career | `lib/studentCareer.ts` + `app/(dashboard)/student/actions.ts` → `components/student/student-profile-modal.tsx` | Joins Form_Responses_1 rows with round-tab enrollments on the **normalized phone** (only key every tab shares). Result is a union snapshot, not an edit history. Rendered as a modal from Classroom, Grades, Interviews, Data Manager, dashboard sections. Statuses are current-state; no change tracking exists in Sheets. |
| Dashboards | `lib/dashboardStats.ts` (pure, unit-tested) + `lib/dashboardOverview.ts` (live loader) + `components/dashboard/dashboard-sections.tsx` | All dashboard numbers are computed per request — no snapshots. `computeRoundHealth`, `computeRegistrationFunnel`, `bucketRegistrationsByWeek`, `computeCourseMix`, `computeStaffCoverage`, `computeDisqualificationBreakdown` (`codes` on `AtRiskStudent`), `computeAttendanceTrend`, `computeGradeHistogram` (+ `computeRoundMaxTotal` percent-of-max bands from stored `WeightsJSON`), `computeDataQuality`, `computeInterviewScoreboard` (attributed via `matchesInterviewFilters`), `computeProfileGaps` (skips test accounts), `computeOpsSummary`. **Grades avg/disqual logic always through roundSettings** — never hardcoded thresholds. |
| Career/impersonation | — | Students have separate portal accounts (National ID + phone verified) to view their own status, results, grades, and appointment dates. Staff manage everything else. |
| Activity feed | `lib/activityLog.ts` + `activityLogStore.ts` | 8 action types: `finalize`, `unfinalize`, `allocate`, `kick`, `interview-status`, `member-add`, `member-remove`, `member-transfer`. Feed never renders phone numbers. |
| Quiz bank | `lib/quizBank.ts` + `lib/quizBankStore.ts` + `lib/courseQuiz.ts` + `lib/courseQuizStore.ts` | Course-owned question bank with QuizSections, QuizVariants, BlanksJSON, ExpectedAnswerJSON. Question types: mcq_single, code_completion, output_trace, essay, practical. Correct answers never leave server. |
| Exam engine | `lib/examToken.ts` + `lib/examAttemptStore.ts` + `lib/examGrading.ts` + `app/exam-kiosk/page.tsx` | Staff launches at `/interviews/exam`, returning an isolated public `/exam-kiosk?attempt=…&token=…` link (no staff session required on submit). Signed HMAC token pins quiz version, question IDs, `randomize`, and server deadline; selection/marks use `selectQuestions` + `computeQuestionMarks`. Submit verifies token, applies payload caps, grades deterministically, and persists a single `ExamAttempts` row. |
| Round membership | `lib/roundMembership.ts` | Transfer guard helpers (add/remove/transfer actions removed as unused). |
| Certificates | `lib/certificates.ts` + `lib/certificateStore.ts` + `lib/certificatePdf.ts` | Issue/revoke. Eligibility only on finalized round with Pass. PDF generation. QR code on PDF (verification metadata, no National ID). |
| Student portal auth | `lib/studentAuth.ts` + `app/student-portal/actions.ts` | Separate HMAC httpOnly `student_session` cookie. National ID + phone verified against existing registration. Own-identity-only sessions. |
| Student portal data | `lib/studentPortalData.ts` + `app/student-portal/page.tsx` + `student-portal-client.tsx` | Own data only: applications, enrollments, grades, status, appointment dates. No instructor emails. Arabic + RTL. Data-usage consent checkbox. |
| Student reports | `lib/studentReports.ts` + `app/(dashboard)/reports/page.tsx` | Acceptance rates + performance breakdown by university/college/faculty/course. Excel export per list. `system_admin`/`admin` only. |
| Student portal i18n | `lib/studentPortalI18n.ts` | AR/EN labels for student portal. |
| Excel export | `lib/excelExport.ts` | SpreadsheetML 2003 XML export. No `xlsx` dependency. |
| National ID security | `lib/nationalIdSecurity.ts` | AES-256-GCM encryption of National ID at rest. `encrypt/decrypt/mask/display/canViewFullNationalId/hashNationalId/nationalIdsEqual`. |
| Student profile tokens | `lib/studentProfileToken.ts` | AES-256-GCM encrypted, expiring `pt_<iv>.<tag>.<ct>` opaque tokens (`server-only`) with optional `viewerEmail` (`sub`) binding so non-admin staff can open `StudentProfileModal` and `/students/[token]` without raw phone or National ID PII ever reaching the browser. Non-admins cannot query by raw phone or National ID. |
| Modal scroll lock | `lib/scrollLock.ts` | Shared ref-counted `lockBodyScroll()` utility used across `<Dialog>`, `StudentProfileModal`, `CommandPalette`, and `MobileNav` so nested overlays never unlock scrolling prematurely. |
| Rate limiting | `lib/rateLimit.ts` | `globalThis`-backed in-memory sliding-window limiter (`checkRateLimit`, `effectiveIpLimit`, `getClientIpFromHeaders`) protecting staff login (`lib/auth.ts` `(ip, email)` + IP spray buckets), Student Portal login, forgot-password, reset-password, `/profile` password changes, and `/verify`. Proxy forwarding headers are only trusted when `TRUST_PROXY=true`; optional `TRUST_PROXY_HEADER` selects a trusted edge header (`cf-connecting-ip`, `x-vercel-forwarded-for`, `x-real-ip`), otherwise rightmost `x-forwarded-for` then `x-real-ip`. |
| Eligibility | `lib/eligibility.ts` | Advisory eligibility policy (college/year/age; `DEFAULT_ELIGIBILITY_POLICY` leaves colleges/years open and returns warnings on `Pass` rather than silently rejecting). Pure + tested. |
| Quiz bank import | `lib/quizBankImport.ts` | Excel-row parsing + required-field/option validation + shortage summary. Pure + tested. |
| Exam randomization | `lib/examRandomization.ts` | Seeded per-candidate question/answer randomization. Pure + tested. |
| Notifications templates | `lib/notifications/templates.ts` | WhatsApp/Email templates for interview/acceptance/rejection/round assignment. |
| Round policy | `lib/roundPolicy.ts` | Round capacity + status transitions (No-show/Retake/Appeal). Pure + tested. |
| Exam kiosk | `app/exam-kiosk/page.tsx` + `lib/examToken.ts` + `lib/examAttemptStore.ts` + `lib/examGrading.ts` + `lib/screenChange.ts` | Standalone public exam route gated solely by signed HMAC token + server deadline (staff launch at `/interviews/exam`). Submit verifies token, re-hydrates pinned questions with matching randomization/marks scaling, grades, and persists a single `ExamAttempts` write + verdict. Screen-change tracker records leave transitions only (500ms debounce) and flags >3 tab/window switches. |
| Student monitor | `lib/studentCareer.ts` (`buildStudentCareers`) + `app/(dashboard)/students/monitor/` | Staff 360° view across all rounds: one career per unique student (National ID keyed, phone fallback), attendance/grades/status per round, certificate count, course/university/faculty filters, Excel export. All staff roles read-only. |

## 7. Data Manager sub-tools

- Quick filter bar (`dataManagerQuickFilter.ts`), advanced filter
  (`dataManagerFilter.ts`), saved presets (`dataManagerPresets.ts`),
  analysis panel (`dataManagerAnalyze.ts`), report templates +
  PDF export (`dataManagerReportTemplates.ts`, `dataManagerPdf.ts`).
- Editing is raw sheet access: respect every §4 storage convention, always
  invalidate caches, always route bulk writes through the write queue.
- Current gate: `system_admin` only (page `data-manager/page.tsx` + all 3
  `data-manager/actions.ts` write actions). See P1 role-gate changes.

## 8. Theming engine (ITI brand)

- `app/globals.css` defines Tailwind v4 `@theme inline` tokens on a **pure
  black + ITI red** identity: `--color-blood-*` red scale recentered on
  `#E30613`, `--color-mist-*` text scale, `--color-panel*` surfaces,
  `--color-itiAccent` bound to the runtime `--theme-accent` variable
  (opacity modifiers like `bg-itiAccent/10` resolve via `color-mix` — no
  config rebuild needed).
- Per-user appearance (`lib/appearance.ts`, persisted in `SystemUsers` K/L/M):
  theme `dark|light`, animations on/off, accent as `#RRGGBB` hex (validated,
  default `#E30613`). Applied at runtime by an appearance provider by setting
  `--theme-accent` / `--background` / animation classes; validated by
  `validateAppearancePrefs`.
- Key utility classes: `glass-panel`, `hud-ring`, `noise-overlay`,
  `animate-rise` (row-in, cascade, pop, shimmer, drift) — defined in
  `globals.css`; prefers-reduced-motion respected via
  `use-prefers-reduced-motion`.
- framer-motion wrappers: **never pass component references across the
  server/client boundary** (an `icon` prop broke `StatCard` once`). Server
  components render content inside tiny client motion wrappers
  (`MotionCard`, `BentoTile`) via children only.

## 9. Hard-won gotchas (violating these broke production)

1. **Server/client boundary**: client components can only receive serializable
   props; never import `lib/users.ts` / `lib/googleSheets.ts` /
   `lib/envSettings.ts` (googleapis, Node `fs`, bcrypt) from client code —
   `server-only` guards exist; the build fails otherwise. Client-safe pure
   modules: `userProfile.ts`, `finalized.ts`, `roundSettings.ts`,
   `appearance.ts`, `validators.ts`, `dashboardStats.ts`, `dates.ts`.
2. `deleteDimension` is 0-based (see §4).
3. `'` text-marker stripping (see §4).
4. Cache invalidation after every write (see §4).
5. **Client row state must re-sync from props** after `router.refresh()` via
   an effect, or bulk/sync updates won't visibly apply until reload.
6. **Dates are DD/MM/YYYY** (`lib/dates.ts` parses explicitly — never trust
   `new Date()` on sheet timestamps).
7. Interviews preview renders 50 rows but bulk/allocate applies to the FULL
   filtered set — keep it that way.
8. **`"use server"` modules may only export async functions** — keep shared
   consts (model lists, rank maps) in client/neutral modules.
9. PII discipline: phones render for admins only; email/national ID are
   search-only for admins (staff global search matches by name only); activity feed excludes PII beyond names; the data-quality widget shows counts + links, never the numbers.
10. Secrets stay in `.env.local` (service-account key, `NEXTAUTH_SECRET`,
    SMTP creds). No PII dumps in the repo; one-time scripts live in `%TEMP%`,
    run, verify, delete. `uploads/` is gitignored — back up with deployments.
11. Never rename a live round tab (foreign keys — §4).
12. Emit SSE events (`lib/emitter.ts`) after mutations users watch live:
    `sync-update` (classroom rows) and `dashboard-update` (scopes:
    finalize/unfinalize/allocate/kick/row-sync/write-job/member-*).
    Emitters live in grades/actions.ts, classroom/actions.ts,
    interviews/actions.ts, lib/sheetsWriteQueue.ts, lib/sseSync.ts.

## 10. Testing conventions

- Runner: vitest. Suites live beside their module: `lib/*.test.ts`.
- Philosophy: pure functions take plain data (rows/headers/settings), so most
  logic is unit-testable without mocking. Motors for sync/sheets live in thin
  server modules.
- Client-safe modules are enforced by tests importing them without server deps.
- New features land **test-first** (see AGENT_RULES.md). `npm test` must be
  green before handing off; 25 suites currently.

---

## Doc maintenance

When your change touches: routes, tabs, columns, roles, theme tokens, business
rules, or gotchas → update the matching section above in the same task, then
log the edit in `.ai-sync/CHANGELOG.md` and `.ai-sync/ACTIVE_STATE.md`.

## 11. Communication (added 2026-12-25)
- Announcements: DB collections `announcements`, `announcement_reads`; Sheets backup tabs Announcements/AnnouncementReads. Admin/system_admin create/archive; role/person targeting.
- Chat: DB collections `chat_channels`, `chat_messages`, `chat_reads`; **no Sheets backup**. Derived groups (role/course/round/task) auto-hidden when inactive/finalized/unassigned; messages never hard-deleted. System_admin can preview/export archive.
- SSE: `announcement:new/update`, `chat:message`. Sidebar unread counts via `/api/unread-counts`.

## 12. Curriculum, audit metadata, sync state, appeals, soft-delete (added 2026-12-27)
- Course profiles: `outcomes[]` + `modules[]` (normalized in `lib/courseProfile.ts`) alongside legacy free-text `syllabus`. Lessons deferred.
- ActivityLog: optional column F `MetadataJSON` (objectType/objectId + allowlisted metadata, redacted by `sanitizeActivityMetadata`). Notification delivery logs: DB collection `notification_logs` (recipients masked via `lib/notificationLogStore.ts`), shown on `/admin/logs`.
- Sync bookkeeping: DB collection `sync_tab_state` (per-tab push/pull last result) recorded by `lib/db/migrate.ts`, shown on DB Sync page.
- Exam appeals: DB collection `exam_appeals` + Sheets backup tab `ExamAppeals` (system/Data Manager tab). Reviewer outcome chosen at decision: `reject|void|retake|grade_override` (`lib/appeal.ts`).
- Soft-delete: `deletedAt` on manual tasks + course configs (Courses col H) + interview assignments (col J); interview slots use `status=archived`. Helpers in `lib/softDelete.ts`. Users, round tabs, Data Manager raw edits, and course files remain hard-delete/admin-gated by design.

## 2026-12-27 addendum (Codex, dynamic access / mobile / admission)
- Permissions: additive custom-role grants on top of fixed base roles (lib/permissions.ts). ole_definitions DB collection stores role code/name/permissions; users store CustomRoleCode + CustomPermissionsJSON snapshot (SystemUsers cols N/O). Session/JWT resolves effective permissions server-side.
- Routes/UI: /admin/roles (system_admin) manages roles/assignments. /reports is permission-scoped (view_reports / export_reports_scoped); non-admin viewers are limited to assigned rounds. /api/mobile/* is staff-only bearer-token JSON API (login/logout/me/rounds/announcements), rate-limited; no student endpoints and no attendance/device binding.
- Settings/config: SiteSettings singleton (Sheets tab + site_settings DB) for branch/admission business flags. Courses adds AdmissionJSON (col I) for advisory per-course admission limits (university/faculty/year/age/registrationOpen); interview eligibility uses it as warnings only. Google-Form ingestion and duplicate-NID DB storage remain unblocked.

## 13. Multi-instance redesign foundation (2026-12-30, incremental)

- **Default runtime unchanged:** `DATA_BACKEND=lokijs` keeps LokiJS (`lib/db.ts`) as live source of truth; Sheets remains backup; single Node process still required for full correctness until cutover.
- **New optional shared infra (env-gated):** Postgres/Drizzle scaffold (`drizzle.config.ts`, `lib/server/db/schema.ts`, `lib/server/db/client.ts`) for phased domain migration; Redis (`lib/server/redis.ts`) for shared rate limits (`lib/rateLimit.ts` async Redis path), cron sync lock (`app/api/cron/sync/route.ts`), and SSE/event pubsub bridge (`lib/emitter.ts`).
- **Uploads:** `lib/server/storage/index.ts` abstracts local disk vs S3-compatible object storage. Avatars now use this adapter (`lib/avatars.ts`); `STORAGE_BACKEND=s3` stores objects in any S3-compatible store, local is default.
- **Local dev infra:** `docker-compose.dev.yml` provides Postgres 16 + Redis 7 + S3 mock (service named `minio`, image `adobe/s3mock`). Full cutover still requires migrating stores/sessions/jobs/uploads and preserving Google Form intake + DB→Sheets backup invariants.
