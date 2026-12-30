<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# ITI Course Manager — agent guide

## Multi-agent handshake (MANDATORY)

This repo is shared by parallel AI agents. Before writing any code, read
`.ai-sync/ACTIVE_STATE.md` and `.ai-sync/ARCHITECTURE.md` (full protocol in
`AGENT_RULES.md`). Before concluding *any* task, update
`.ai-sync/ACTIVE_STATE.md` + `.ai-sync/CHANGELOG.md` with the exact changes
you made (and `ARCHITECTURE.md` if routes, tabs, columns, roles, theme tokens,
or business rules moved). Validation bar for handoff: `npm test` green, then
eslint/tsc on touched files, then the webpack build below when no dev server
holds `.next/`.

Next.js 16 App Router + next-auth (credentials/JWT). **Live source of truth
is the embedded LokiJS DB** (`lib/db.ts`, `./data/iti.db.json`, gitignored);
Google Sheets is a dual-written backup mirror (`lib/db/migrate.ts`, cron
`/api/cron/sync`). Reads are DB-first (populate-through from Sheets). Dark
red/black glassmorphism UI (Tailwind v4 + framer-motion), persisted
light/dark/system theme via `data-theme` (see `lib/theme.ts`).

**Single-instance constraints (do not scale past one Node process without
rework):** LokiJS file DB + in-process SSE emitter (`lib/emitter.ts`),
in-memory rate limits/caches/OTP challenges, disk uploads (`./uploads/`).
Run exactly one server instance against one DB file.

## Commands

- `npm run dev` — local server (`:3000`). `npm run tunnel` exposes it (`lt`).
- `npm run lint` — eslint. `npm test` — `vitest run` (87 suites / 732 tests under `lib/`/`app/`).
- `npm run build` — **always use `npx next build --webpack`**: the production
  Turbopack build panics on this machine (`AssetContent::file was canceled`).
  Prefix with `NODE_OPTIONS='--max-old-space-size=4096'` — plain builds OOM.

## Architecture map

- `app/page.tsx` — redirects by role. `proxy.ts` (middleware) gates every
  non-public route to login and bounces `/admin/*` for staff roles.
- Routes (`app/(dashboard)/`): `admin/` (dashboard + analytics + `users/`),
  `interviews/` (triage + round allocation), `classroom/` (attendance/grades
  grid), `grades/` (read-only totals + finalize), `data-manager/` (raw sheet
  editor), `coordinator/`
  (dashboard), `profile/` (self-service). API: `api/auth`, `api/avatar`,
  `api/sheets-jobs`, `api/stream` (SSE via `lib/emitter.ts`).
- Each feature folder is self-contained: `page.tsx` (server: session gate +
  data load) + `actions.ts` (`"use server"`) + client `*.tsx`.
- Shared UI: `components/layout/` (shell/sidebar/header), `components/ui/`
  (stat-card, motion-card, bento-tile, user-avatar, skeletons, chart-tooltip),
  `components/project-sync/` (shared grade-sync panel).

## Data model (Google Sheets: main + settings files)

- Main file (`MAIN_SPREADSHEET_ID`): `Form_Responses_1`, round tabs.
- Settings file (`SETTINGS_SPREADSHEET_ID`, required): `SystemUsers`,
  `InterviewAssignments`, `FinalizedRounds`, `RoundSettings`, `ActivityLog`
  (there is **no `Settings` tab**). Resolved via
  `getSettingsSpreadsheetId()` — never fall back to MAIN. Settings metadata
  uses `getSettingsTabsWithIds()` (own cache); `getAllTabsWithIds()` stays
  MAIN-only.
- `Form_Responses_1` — applicant master. Key columns resolved **by header
  name at runtime**, but the allocator row mapper uses positions: timestamp
  `row[0]`, name `row[3]||row[2]`, phone `row[5]`, university `row[6]`,
  faculty `row[7]`, course `row[9]`. Computed columns auto-create on demand:
  `Interview`, `Round`, `Final Status`. Sheet row = `index + 2`.
- `SystemUsers` — `A:M` = Email, PasswordHash, Role, (blank header) AssignedRounds,
  (blank header) ResetToken, (blank header) TokenExpiry, Name, Phone, NationalId,
  Avatar, Theme, AnimationsEnabled, AccentColor. D/E/F header cells are literally
  blank but the data is real and read **positionally** (`row[3..5]`) — never
  reorder or "fix" those headers. Email is the immutable identity key (login,
  JWT id, assignment matching). Test accounts
  (`admin|system|instructor|coordinator@iti.local`, see `isTestAccount`)
  skip profile requirements.
- `InterviewAssignments` — `Id, Course, StartDate, EndDate, University,
  Faculty, Instructors (comma emails), CreatedBy, CreatedAt`. Empty
  university/faculty = all. Auto-created on first read.
- `FinalizedRounds` — `Round, FinalizedAt, FinalizedBy, WeightsJSON`.
  Auto-created on first finalize. Never rename round tabs (see below).
- `RoundSettings` — `Round, UpdatedAt, UpdatedBy, SettingsJSON`: one **JSON
  blob** per round (not one column per rule). Keys: `taskMode, taskMax,
  maxAbsences, maxMissedTasks, quizMax, quizMin, projectMax, projectMin,
  minTotal` (0 disables the 5th status gate). Missing row/key =
  `DEFAULT_ROUND_SETTINGS`.
- `ActivityLog` — `Timestamp, ActorEmail, Type, Round, Course, Detail`;
  append-only, types include `finalize|unfinalize|allocate|kick|interview-status`
  plus P5 `member-add|member-remove|member-transfer` (see
  `lib/activityLog.ts` for the full set), never logs phone numbers.
- Round tabs — one per classroom round, copied applicant rows + `Day N` /
  `Task N` columns + grades + `Total` (appended at finalize). **Tab titles
  are foreign keys** (assignedRounds, Round column, assignment scope):
  never rename a live round tab.

## Auth & roles

- Roles: `system_admin` > `admin` > `instructor` > `coordinator`. Homes:
  admins → `/admin`, instructors → `/instructor`, coordinators → `/coordinator`.
- Session carries `role`, `assignedRounds`, `name`. Profile edits refresh via
  `useSession().update()` + the JWT `trigger === "update"` branch in
  `lib/auth.ts` (re-reads the sheet) — no re-login needed.
- Server-action role matrix (enforce in the action, never trust the UI):
  admins pass through; instructors are scope-checked against their own
  assignments via a server-side row read; coordinators are denied sensitive
  writes. Sensitive user management (`admin/users`) is system_admin-only.
- `/profile` self-service may only write name/phone/nationalId/avatar/password
  — role, rounds, and email are unwritable there (privilege-escalation guard).
- Avatars: upload via `POST /api/avatar` (self or admin-for-other), served by
  `GET /api/avatar/[token]` (auth required). Files live in `./uploads/`
  (gitignored — back up with deployments). JPEG/PNG/WebP ≤ 2MB, magic-byte
  sniffed. Missing photo = gradient-initial fallback (`UserAvatar`).

## Business rules (single implementations — fix bugs there, not in copies)

- Status engine: `lib/classroomStatus.ts` — Disqualified at ≥2 absences or ≥3
  missed tasks (empty or `"0"`; Project/Quiz/Bonus never count as tasks);
  Pass needs ≤1 absence, ≤2 missed, quiz > 10/30. No auto-pass anywhere:
  interview-Pass only grants course entry.
- Grade math: `lib/grading.ts` `computeWeightedTotal` (2-decimal rounding) —
  used by both the finalize writer and finalized display so screen and sheet
  can never disagree. Weights validated by `validateWeights`.
- Finalize lifecycle: modal weights → one merged `values.batchUpdate`
  (staff revoke + Final Status + Totals) → `sortRange` desc by Total →
  `FinalizedRounds` row (re-finalize refreshes it). Finalized rounds vanish
  from Classrooms for everyone (list filter + URL guard + data-action guard)
  and render read-only in Grades with stored-weight totals. Unfinalize clears
  statuses + tracking row; staff access stays revoked (one-way, by design).
- Interview filter: `lib/interviewFilter.ts` is the ONLY filter implementation
  (fuzzy course/uni, AR/EN faculty aliases, DD/MM/YYYY dates, fail-open on
  unparseable timestamps). UI filtering and server scope checks share it.
- Egyptian validators: `lib/validators.ts` — 14-digit structural ID checks
  (century 2/3, real calendar date, official governorate set; the check digit
  is deliberately NOT enforced — no reliable public formula), mobile
  `01[0125]xxxxxxxx` with `+20`/spacing normalization.
- Project-grade sync: `syncProjectGradesAction` + pure parser in
  `lib/projectGradeSync.ts` (Evaluation Form col B phone, col M Total;
  unmatched phones reported, never silently dropped).
- Big writes go through `lib/sheetsWriteQueue.ts` (FIFO, ~50 writes/min);
  job status via `api/sheets-jobs`.

## Conventions & hard-won gotchas

- **Server/client boundary**: Client Components can only receive serializable
  props — never pass component references ( broke `StatCard` via an `icon`
  prop once). Pattern: server component renders content inside a tiny client
  motion wrapper (`MotionCard`, `BentoTile`). Pure helpers needed by clients
  live in import-clean modules (`userProfile.ts`, `finalized.ts`) — never
  import `lib/users.ts`/`googleSheets.ts` (googleapis, `fs`, `bcrypt`) from
  client code or the build fails on Node built-ins.
- **`deleteDimension` is 0-based**: sheet row N → `startIndex: N - 1`. The
  classroom kick once deleted the row *below* its target because of this.
- **Sheet reads**: `FORMATTED_VALUE` returns display strings; leading `'`
  text-markers are stripped on read (`addSheetRow`/`asSheetText` re-add them
  on write so `010…` phones and 14-digit IDs survive as text).
- **Caches**: module-level TTL caches + React `cache()` everywhere in lib —
  every writer must call the matching invalidator (`invalidateTabCache`,
  `invalidateUsersCache`, …) or the UI shows stale data after mutations.
- **ansible-style UI state**: rows keep editable state locally but MUST sync
  from props via effect after `router.refresh()`, or bulk/sync updates won't
  visibly apply until reload.
- **Dates are DD/MM/YYYY** (`lib/dates.ts` parses explicitly — never trust
  `new Date()` on sheet timestamps). SessionStorage filter persistence is
  skipped in locked (instructor) mode.
- **Interviews table cap**: preview renders 50 rows but bulk/allocate always
  apply to the FULL filtered set — keep it that way.
- **Secrets**: service-account key, `NEXTAUTH_SECRET`, mail/API keys stay
  in `.env.local`. No PII in the repo — one-time import scripts live in
  `%TEMP%`, run, verify, delete.
- **`"use server"` modules may only export async functions** — keep shared
  consts (model lists, rank maps) in client/neutral modules.
- Interviews contacts: phone renders for admins only; email/national ID are
  search-only, never rendered. Registration headers resolve contact columns
  dynamically (`email` / `id|national` match) with graceful absence.

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
