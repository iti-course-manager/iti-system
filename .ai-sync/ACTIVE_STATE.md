# ACTIVE_STATE.md — it works / it's broken / what's next

> **Protocol:** Read this before starting work. Update it when you finish.
> This file is the live pulse of the repository. If reality and this file
> disagree, fix the file in the same task.
>
> Verified: 2026-12-02, against the working tree.

---

## ⚠️ Working-tree status

`origin/main` is at the 2026-11-24 sweep (`b3cdd17` + doc follow-up `16fac78`).
As of 2026-12-02 the tree holds **uncommitted docs-only changes**:
`docs/spec-implementation-plan.md`, `docs/data-sources.md`, `AGENTS.md`, and
`.ai-sync/*` (plan review + drift correction). **No production code changed.**
See `.ai-sync/CHANGELOG.md` for the history.

## ✅ Fully working (verified by tests / build passes)

### Auth, roles, routing
- Credentials login (bcrypt), JWT sessions, password reset via SMTP + reset tokens.
- Role homes + route gating via `proxy.ts` + server-side re-checks.
- Test accounts (`@iti.local`) bypass profile requirements.

**Tests:** 25 vitest suites, 256 tests green (2026-12-02, `npm test`).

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

**Both streams cleared to start from `origin/main`:**
- **Seaglass alpha** → branch `seaglass/p2-classroom-p5-allocation`, start P2
- **Big pickle** → branch `bigpickle/p3-identity-p4-exam`, start P3

Candidate next items (ask the user before starting):
1. **Grades screen weights** — read `RoundSettings` in grades page instead of
   `DEFAULT_SETTINGS` (screen/sheet consistency).
2. Production-build green run (once dev server holds no lock).
3. Coordinator/instructor dashboard parity for scoreboards (see admin
   widgets; instructors get own-slice only — coordinator could get own scope).

### Spec implementation plan (2026-12-02) — awaiting approval

- **`docs/spec-implementation-plan.md`** — full written plan for the 8 supplied
  functional areas (quiz bank/exam, interviews, allocation, identity,
  classrooms, rules, Data Manager, guide). Planning only; **no code changed**.
- Phased order: P1 foundations + role gates + `minTotal` schema → P2 classroom
  truth → P3 identity/certificates → P4 exam engine → P5 allocation hardening
  → P6 Data Manager gate + guide → P7 analytics/hardening.
- **Blocker resolved (2026-12-02):** the two live spreadsheet links the user
  supplied match the existing `.env.local` values (`MAIN_SPREADSHEET_ID` =
  `17XAW…`, `SETTINGS_SPREADSHEET_ID` = `1rqIgz…`). Recorded in
  `docs/data-sources.md` with IDs redacted (public repo). **No fake-data mirror
  exists** — confirm whether one is needed.
- Recommended first coding slice: **P1** (low risk, unblocks the rest,
  test-first). **User chose "review plan more first" (2026-12-02)** — coding not
  started.
- **Locked decisions (2026-12-02):** two live files only (no fake mirror);
  keep `Bonus`; `Quiz N` columns display-only; staff-authenticated kiosk exam.
  Still open: coordinator triage scope, vocabulary migration, no-interview
  courses, certificate scope, question types, E2E tooling (plan §12).

### Plan review vs live sheets (2026-12-02) — read-only probes, no writes

| Check | Result | Plan impact |
|-------|--------|-------------|
| `RoundSettings` shape | `Round, UpdatedAt, UpdatedBy, SettingsJSON` — **one JSON row**, 0 data rows | `minTotal` is a **JSON key**, not an appended column (corrected) |
| National ID source | `Form_Responses_1` col E header `National ID`; `test1` round tab also has it | No migration; M3 = verify + backfill only (corrected) |
| Allocation gate | `allocateToRoundAction` L215 + `data-manager/page.tsx` L9 = `admin`+`system_admin` | P1/P5/P6 change to `system_admin`; sidebar `/data-manager` needs `systemAdminOnly` |
| Percent-of-max denominator | `computeRoundMaxTotal` excludes bonus; totals above max clamp to top bucket | Already spec-compliant |
| Absence vocabulary | `isAbsence` matches only `"Absent"`; blanks are not absences | P2 must accept `Not Present` + `Absent`, keep blank = not recorded |
| `minTotal` unit | `computeWeightedTotal` = raw components × chosen weights (not /100) | Gate compares weighted total; live preview vs finalize weights can flip a row → finalize preview must show flip count |
| `SystemUsers` | 31 rows; header slots D/E/F **blank** but data positional (`row[3..5]`); K/L/M = Theme/Animations/Accent | Doc drift fixed; never reorder D–F |
| Scope data | All 3 instructors + 24 coordinators have **empty** `AssignedRounds`; `InterviewAssignments` has 3 rows | Instructor/coordinator classroom lists resolve empty today — operational gap to confirm with user |

- Drift corrected in `AGENTS.md` + `.ai-sync/ARCHITECTURE.md`: removed the
  non-existent `Settings` tab, documented `RoundSettings` as JSON,
  `ActivityLog`, `SystemUsers` K:M, and blank D/E/F headers.

### Voice-note cross-check (2026-12-02) — all 9 recordings

- All 8 WhatsApp voice notes from 2026-11-26 **plus the 2026-12-02 follow-up**
  transcribed (Groq Whisper via the project's `GROQ_API_KEY`; transcripts in
  `%TEMP%`, nothing committed). Plan header now records both sources.
- The plan already matched the recordings on: quiz-bank controls (per-course
  categories, per-question points, total marks, pass mark, random draw, timer),
  kiosk identity (Name/Phone/National ID), auto-grade + auto-approve/reject,
  National-ID-keyed profiles, `system_admin` allocation with date/faculty/
  university filters and custom round name, allocated rows leaving Interviews,
  new classroom = Final Project + Final Quiz, Day/Task add-remove, checkmark or
  numeric tasks, per-round pass rules → red row, Excel-like Data Manager
  (`system_admin`), and the "How to use" guide.
- **Plan amended:** Area 1 form independence (the form must keep working if the
  site goes down), Area 3 no-show stays pending + instructor **and** coordinator
  run the kiosk, Area 7 failing rule shown as text on the row.
- **Decisions locked (2026-12-03):** scratch spreadsheet **REJECTED** — main +
  settings only; Bonus **present at creation**; question bank **course-owned**
  (`QuizQuestions` gains `CourseId`, `CourseQuizzes` assembles via
  `QuestionSelectionJSON`); attendance **three states** (Present/Excused/Not
  Present). Data-model table + Appendix A updated.
- **Quiz-file additions (2026-12-03):** course-ending quiz files supplied
  (Python 1–4, SQL exam, model answers + answer keys) — binary content not
  readable here; design captured from description. Interview quizzes reuse the
  same `QuizDefinitions` + `QuizQuestions` structure; answers server-side.
  Expanded quiz-bank schema: `QuizSections` (MCQ/code/output-trace/essay/
  practical with weight), `QuizQuestions.Type` (`mcq_single`|
  `code_completion`|`output_trace`|`essay`|`practical`), `BlanksJSON`,
  `ExpectedAnswerJSON`, `QuizVariants` (Model A/B/C/D). New **task integrity
  flag** per student per task (`ai` / `copied` via parallel `Task N Source`
  column) — chips in UI, grade unchanged, write queue, freeze on finalize.
- **All decisions locked (2026-12-03):** scratch spreadsheet **REJECTED** — main +
  settings only; Bonus **present at creation**; question bank **course-owned**
  (`QuizQuestions` gains `CourseId`, `CourseQuizzes` assembles via
  `QuestionSelectionJSON`); attendance **three states** (Present/Excused/Not
  Present); coordinator triage = exam console + assigned scope only; interview
  vocabulary migration = dual-read + batch rewrite after P5; no-interview
  courses = auto-`Approved` + audit note; certificates = profile + internal PDF
  first; question types = MCQ + true/false first; E2E tooling = vitest + manual
  QA; transfer guard = confirm-with-copy **(c) with (b) underneath**. Data-model
  table + Appendix A updated.
- **Newly designed gap (12-02 recording):** **round membership add / remove /
  transfer** — the spec requires it but only `kickStudentFromRoundAction`
  (phone-keyed) exists. New Area 6 block: add = append `Approved` applicant and
  write `Round`; kick = back to the pool; transfer = move round A → B carrying
  every grade cell (voice warns the current move cancels grades). P5, role
  matrix, test matrix and acceptance scenario 11 updated.

Anything else: the user decides; then this list is updated when work starts
and cleared when it lands.
