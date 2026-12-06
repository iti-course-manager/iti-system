# ACTIVE_STATE.md — it works / it's broken / what's next

> **Protocol:** Read this before starting work. Update it when you finish.
> This file is the live pulse of the repository. If reality and this file
> disagree, fix the file in the same task.
>
> Verified: 2026-12-02, against the working tree.

---

## ⚠️ Working-tree status

`origin/main` is at commit `af86148` (seaglass P6+P7). All committed implementation work:
P1 foundations (`ba3a1eb`), P2 classroom truth + P5 allocation hardening (seaglass alpha,
`01ed489`), P3 identity + certificates + P4 exam engine (big pickle, `1b4a143`),
P6 Data Manager + P7 analytics (seaglass alpha, `af86148`). Untracked `docs/`
directory remains. Big pickle branch `bigpickle/p6-guide-p7-exam-analytics`
still in progress. See `.ai-sync/CHANGELOG.md` for the history.

## ✅ Fully working (verified by tests / build passes)

### Auth, roles, routing
- Credentials login (bcrypt), JWT sessions, password reset via SMTP + reset tokens.
- Role homes + route gating via `proxy.ts` + server-side re-checks.
- Test accounts (`@iti.local`) bypass profile requirements.

**Tests:** 41 vitest suites, 418 tests green (2026-12-06, `npm test`).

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

---

## 🐛 Known bugs / debt (in progress or accepted)

### Active blockers
| Item | State |
|------|-------|
| Production build | **Cannot run while a dev server holds `.next/`** — `EBUSY` on `rmdir`. Not a code bug. Stop `next dev` (PID-known pattern) then run `NODE_OPTIONS='--max-old-space-size=4096' npx next build --webpack`. |
| Uncommitted work | **Resolved (2026-11-24)** — single sweep commit `b3cdd17` pushed to `origin/main` at `https://github.com/iti-course-manager/iti-system`. Working tree clean. |
| Grades screens show `DEFAULT_SETTINGS` weights | `app/(dashboard)/grades/page.tsx` hardcodes `DEFAULT_SETTINGS` instead of round overrides from `RoundSettings` tab — totals shown may disagree with round rules until synced. Display gap only; finalize math itself uses validated weights. |
| Repo-wide eslint errors in `.opencode/` skill scripts | Tooling noise, unrelated to app code. Ignore unless asked. |
| Formula check digit not enforced | Intentional (no reliable formula). Do not "fix". |
| AI Cleaner removed | Legacy `app/(dashboard)/ai-cleaner/` deleted in this working tree (Gemini key still listed in env editor as legacy). |

### Accepted-by-design behaviors
- No auto-pass anywhere (interview Pass ≠ round Pass).
- Unfinalize keeps staff write access revoked (one-way).
- Quiz check-digit / project gate > 0 semantics live in `RoundSettings` defaults.
- Avatars: missing photo → gradient-initials fallback (not a bug).

---

## 📌 Next targets (user-driven additions)

Done in the immediate past cycles (all green):
- Dashboard rebuild + 11 additions (funnel, trends, round averages, expiring
  assignments, staff coverage, finalization history, sync-health chip, CSV
  export, global search, SSE live refresh, activity feed).
- Second dashboard wave: disqualification breakdown, attendance sparklines,
  percent-of-max grade distribution (option A denominator — user-confirmed),
  data-quality widget, interviewer scoreboard, profile gaps, ops strip.
- **Graphify knowledge graph (2026-10-30)** — installed Graphify CLI v0.9.97,
  generated `graphify-out/graph.json` (96,611 nodes, 138,050 edges,
  4,944 communities) + `graphify-out/GRAPH_REPORT.md` + `graphify-out/graph.html`
  from commit `0bc0bdc3`. AGENT_RULES.md mandates querying `graphify-out/`
  before writing code instead of recursively reading directories.
- Ambassador leaderboard: **cancelled** by user (no ambassador column exists).
- **GitHub push (2026-11-24)** — remote `origin` currently
  `https://github.com/iti-course-manager/iti-system.git`; all work pushed as
  `b3cdd17` via one commit sweep (347 files). Remote's auto-generated
  placeholder `Initial commit` was overwritten with `--force-with-lease`.
  `.next-verify/` (1.46 GB) gitignored; full `graphify-out/` (116 MB) included
  per user choice (GitHub warned `graph.json` 94.93 MB exceeds 50 MB advisory
  but is under the 100 MB hard limit).
- **Org transfer + collaborator access (2026-11-24)** — the repo was
  transferred from `Ahmed-Eladham/iti-system` to
  `iti-course-manager/iti-system` (org owned by the project owner) and is now
  **public** (was private at transfer time). The old Write invitation was
  deleted and `Mohamed-Rashwan-Bonus` re-invited with **Admin** permission
  (invitation `346085165`, pending acceptance). Personal repos cannot grant
  Admin to collaborators (HTTP 422), hence the transfer.
- **Public-exposure verification (2026-11-24)** — re-checked after the user asked
  whether API keys were public: `.env.local` is ignored by `.env*` (except
  `.env.example`), absent from all Git objects/history and from the public
  GitHub tree; raw `main/.env.local` returns HTTP 404. No real-looking `sk-*`
  or private-key header in tracked HEAD; historical `sk-` hits were false
  positives (CSS/React keys/lockfile/graph cache). Only `.env.example`
  placeholders and documented `@iti.local` test credentials are public.

- **P1 Foundations — COMPLETE (2026-12-03)** — committed as `ba3a1eb` on `main`:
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
  - `lib/cacheInvalidation.test.ts`: isSystemTab tests for new tabs
  - `lib/authGate.ts` + `lib/authGate.test.ts`: pure isSystemAdmin /
    canViewDataManager / canEditDataManager role-check helpers
  - `lib/courseConfig.ts` + `lib/courseConfig.test.ts`: pure course config
    types, validation, row parsing for the Courses settings tab
  - `lib/courseConfigStore.ts`: server-only IO with ensureTab,
    getCourseConfig, getAllCourseConfigs, upsertCourseConfig
    (cache invalidation wired)
  - `app/(dashboard)/data-manager/actions.ts`: system_admin gate on
    updateRowAction, deleteRowAction, addRowAction via shared
    requireSystemAdmin
  - npm test: 27 suites / 281 tests green. eslint + tsc clean.

### P2 Classroom truth + P5 Allocation hardening — COMPLETE (seaglass alpha, `01ed489`)

- `lib/attendance.ts`: Present/Excused/Not Present; default Not Present; blank =
  not recorded; legacy Absent→Not Present + Attended→Present dual-read
- `isAbsence`: accepts Not Present + legacy Absent; Excused/blank excluded
- `lib/classroomStatus.ts`: 5-gate (absences, missed tasks, min Final Quiz,
  min Final Project, min Total)
- `lib/classroomStructure.ts`: dynamic Quiz N columns (read-only, not a task)
- `lib/roundData.ts`: quizNames/quizValues, exact Final Quiz resolution,
  grade-order preserved, attendance normalization
- `app/(dashboard)/classroom/actions.ts`: syncStudentRowAction per-cell
  batchUpdate by resolved header
- `app/(dashboard)/grades/page.tsx`: reads RoundSettings instead of
  DEFAULT_SETTINGS
- `lib/roundMembership.ts`: checkAllocatable, buildTransferRow,
  confirm-with-copy guard, carriedHeaders
- `app/(dashboard)/classroom/membership-actions.ts`: add/remove/transfer
  with confirm-with-copy, append-first-then-delete, deleteDimension 0-based
- `lib/activityLog.ts`: member-add/member-remove/member-transfer actions
- `lib/dashboardEvents.ts`: member-* scope
- `app/(dashboard)/interviews/actions.ts`: allocateToRoundAction system_admin
  only; server re-read per row; Interview ∈ {Approved, Pass} + Round empty;
  batch error report; sheetsWriteQueue; ActivityLog + SSE

### P3 Identity + certificates + P4 Exam engine + question bank — COMPLETE
(big pickle, `1b4a143`)

- `lib/quizBank.ts` + `lib/quizBankStore.ts`: course-owned question bank,
  QuizSections, QuizVariants, BlanksJSON, ExpectedAnswerJSON
- `lib/courseQuiz.ts` + `lib/courseQuizStore.ts`: course binding,
  pass/duration overrides
- `lib/examToken.ts` + `lib/examAttemptStore.ts` + `lib/examGrading.ts`:
  signed HMAC token, server deadline, submit verification + grading,
  auto-grade → Approved/Rejected, no-show stays pending
- `lib/studentCareer.ts`: National ID keyed profiles, phone fallback
- `lib/certificates.ts` + `lib/certificateStore.ts` + `lib/certificatePdf.ts`:
  issue/revoke, eligibility on finalized Pass only, PDF generation
- `app/(dashboard)/quizzes/*`: question bank UI (list, new, editor)
- `app/(dashboard)/student/certificateActions.ts`: certificate actions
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

---

## Candidate next items (ask the user before starting)
1. **Grades screen weights** — read `RoundSettings` in grades page instead of
   `DEFAULT_SETTINGS` (screen/sheet consistency).
2. Production-build green run (once dev server holds no lock).
3. Coordinator/instructor dashboard parity for scoreboards (see admin
   widgets; instructors get own-slice only — coordinator could get own scope).

## Completed plan decisions (all locked 2026-12-03)
- Scratch spreadsheet **REJECTED** — main + settings only
- Bonus **present at creation**
- Question bank **course-owned**
- Attendance **three states** (Present/Excused/Not Present)
- Coordinator triage = exam console + assigned scope only
- Interview vocabulary migration = dual-read + batch rewrite after P5
- No-interview courses = auto-`Approved` + audit note
- Certificates = profile + internal PDF first
- Question types = MCQ + true/false first
- E2E tooling = vitest + manual QA
- Transfer guard = confirm-with-copy **(c) with (b) underneath**

All `.ai-sync` files updated to reflect completed state.
