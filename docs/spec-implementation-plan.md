# ITI Course Manager — Spec Implementation Plan

> **Status:** historical plan (2026-12-02) — phases below have since been implemented; capacity/scheduling expectations were later superseded by auto people-count with no manual capacity (2026-12-31).
> **Authored:** 2026-12-02.
> **Scope:** the 8 functional areas supplied by the user, plus the existing
> dashboard/analytics constraints.
> **Sources:** the written 8-part spec **and** the original WhatsApp voice notes
> (9 recordings: 8 from 2026-11-26 + 1 from 2026-12-02, transcribed 2026-12-02).
> Every voice requirement is either mapped below or listed as an open question
> in §12.
> **Handoff rule:** every implementation phase must end with `npm test` green,
> eslint/tsc clean on touched files, `.ai-sync/ACTIVE_STATE.md` +
> `.ai-sync/CHANGELOG.md` updated, and `ARCHITECTURE.md` updated whenever a
> route, tab, column, role, or business rule moves.

---

## 0. Executive summary

The existing app already covers auth, role routing, Google Sheets persistence,
classroom attendance/grading, finalization, interviews triage, allocation,
student 360° snapshots, dashboards, and Data Manager. The spec adds a **course
configuration layer**, a **question-bank/exam engine**, **National-ID-keyed
student identity**, **certificates**, **per-course rules**, a **system-admin-only
Data Manager**, and a **built-in guide**.

The work is too large for one change. It is split into 7 implementation phases
(Section 9). The order is dependency-driven:

1. **Foundations** — schema helpers, course config, role gates, settings
   extensions. Low risk, unblocks everything else.
2. **Classroom truth** — naming (`Final Project` / `Final Quiz`), attendance
   vocabulary, `minTotal`, and one grading path shared by screen and sheet.
3. **Identity** — National-ID re-keying, student profile aggregation,
   certificates.
4. **Quiz bank + exam engine** — the highest-risk slice; must not start before
   identity and role plumbing are stable.
5. **Allocation hardening** — system-admin-only gate, server-side eligibility
   re-check, approved-only enforcement.
6. **Data Manager + guide** — system-admin-only full dataset and the how-to-use
   page.
7. **Analytics + hardening** — dashboard parity, percent-of-max distribution
   excluding bonus, load/quota checks.

**Merge gates:** no phase ships without its test matrix rows green (Section 10),
a cache-invalidation review, a role-gate review, and a migration dry run.

---

## 1. Baseline audit — current code vs spec

| # | Spec area | Current state | Gap | Severity |
|---|-----------|---------------|-----|----------|
| 1 | Google Form/Sheets source of truth | Main + settings spreadsheets are the two live files (confirmed 2026-12-02); no fake mirror | Docs existed only as prose; no `docs/data-sources.md` yet | Low |
| 2 | Quiz/question-bank management | Only external Google-Form quiz-score sync (`lib/quizScore.ts` + `lib/quizGradeSync.ts`); no bank, categories, weights, random selection, timer, or in-system exam | Entire feature missing | High |
| 3 | Interviews: in-system timed exam or manual grading; launch by instructor/coordinator; collect name/phone/ID; auto-grade + auto-approve/reject; Approved/Rejected/Waitlist with yellow Waitlist; approved stay until allocated | Manual status + external score sync only; page allows admin/instructor, not coordinator; vocabulary is `Pass`/`Reject`/`Waitlist`; Waitlist is amber; allocated rows hide when `Round` is non-empty | Exam engine, launch role, vocabulary, identity capture, auto-status | High |
| 4 | Round allocation: system_admin only; Approved only; date range + multi-faculty + multi-university filters; custom round name | Filters + custom name exist; allocation gate is `admin` + `system_admin` (`interviews/actions.ts` ~L215); action trusts client payload rows; UI only sends Pass rows | Gate, server-side eligibility re-check, approved-only vocabulary | Medium |
| 5 | Student profiles keyed by National ID; aggregate applications/acceptances/rejections, interview + course grades, pass/fail history, certificates | Modal exists; join is on normalized **phone** (`lib/studentCareer.ts`); no certificates; no dedicated profile page | Re-key, extend aggregation, certificate storage/display | High |
| 6 | New classrooms start with Final Quiz + Final Project; instructors/admins/system_admins add/remove Day/Task/Quiz columns; attendance defaults Not Present with Excused/Present; tasks checkmark or numeric max; quizzes numeric max | Init headers are `Day 1`, `Task 1`, `Bonus`, `Project`, `Quiz`; allocation/add-day write `Absent`; attendance options are `""`/Present/Absent/Excused; structure actions support only Day/Task | Header naming, attendance vocabulary, dynamic Quiz columns, binary-task UI | Medium |
| 7 | Course rules: max absences, max missed tasks, min Final Quiz, min Final Project, min Total; any failure = red row + Disqualified | `RoundSettings` has maxAbsences/maxMissedTasks/quizMin/projectMin; **no `minTotal`**; `lib/classroomStatus.ts` has no total gate; `buildGradeRoundData` uses `DEFAULT_SETTINGS` and a simplistic total | Add `minTotal`, wire status engine + classroom/dashboard, unify grading | High |
| 8 | Data Manager = full Excel-like dataset, system_admin only; built-in guide documents every feature + workflow | Data Manager allows `admin` + `system_admin` (`data-manager/page.tsx` L9); no guide route | Gate, guide route/content, nav link | Medium |

**Known correctness debt that blocks Area 7:**
- `app/(dashboard)/grades/page.tsx` reads `DEFAULT_SETTINGS` instead of
  `RoundSettings`.
- `lib/roundData.ts` `buildGradeRoundData` computes `totalScore` with a local
  formula instead of `computeWeightedTotal`.
- `lib/classroomStatus.ts` `isAbsence` only recognizes `"Absent"`.
- `lib/dashboardStats.ts` builds status rules without a total gate.

These must be fixed in the same phase as `minTotal`; otherwise the screen, the
status engine, and the finalized sheet can disagree.

---

## 2. Architecture invariants (apply to every phase)

1. **Two spreadsheets, never one.** Main = applicant + round data. Settings =
   operational metadata. `getSettingsSpreadsheetId()` must never fall back to
   MAIN. New operational tabs go in the settings file.
2. **Sheets is the database.** No SQL/ORM. All writes are `values.*` or
   `batchUpdate`; big/bulk writes go through `lib/sheetsWriteQueue.ts`.
3. **Tab titles are foreign keys.** Never rename a live round tab. New system
   tabs must be added to `SYSTEM_TAB_KEYS` in `lib/googleSheets.ts` so
   `filterRoundTabs()` never exposes them as classrooms.
4. **One implementation per business rule.** Status lives in
   `lib/classroomStatus.ts`; grade math in `lib/grading.ts`; interview filtering
   in `lib/interviewFilter.ts`; date parsing in `lib/dates.ts`; ID/phone
   validation in `lib/validators.ts`. Extend these, never fork them.
5. **Cache discipline.** Every writer calls the matching invalidator
   (`invalidateTabCache`, `invalidateTabsCache`, `invalidateUsersCache`,
   `invalidateRoundSettingsCache`, plus new ones). Add a
   `lib/cacheInvalidation.test.ts` row for every new store.
6. **Server/client boundary.** Client components receive serializable props
   only. Pure config/types live in import-clean modules (like
   `roundSettings.ts`); IO lives in `*Store.ts` server modules.
7. **PII discipline.** Phones render for admins only; email/national ID are
   search/identity keys and are never rendered as columns. Exam tokens and logs
   must never contain raw National IDs in URLs or client-readable payloads.
8. **No auto-pass.** An interview result grants course entry only; it never
   sets a classroom Pass. Exam auto-approval sets the **interview** verdict,
   not the round verdict.
9. **Dates are DD/MM/YYYY**; never `new Date()` on a sheet timestamp.
10. **Audit + live updates.** User-visible mutations emit
    `emitDashboardUpdate(...)`; sensitive actions append to `ActivityLog`.
11. **No secrets/PII in the repo.** `.env.local` stays local/untracked.
    One-time PII scripts live in `%TEMP%`, run, verify, delete.

---

## 3. Target data model

All new operational tabs live in the **settings spreadsheet**. Main stays
applicant + round data.

### 3.1 New settings tabs

| Tab | Columns (order is the contract) | Key / uniqueness | Notes |
|-----|--------------------------------|------------------|-------|
| `Courses` | `Course`, `DisplayName`, `InterviewRequired`, `Active`, `CreatedAt`, `UpdatedAt` | `Course` normalized (`lib/normalizeCourse.ts`) | Seeds from unique `Form_Responses_1` course values on first read. `InterviewRequired` is `TRUE`/`FALSE` text. Missing row = interview required (legacy default). |
| `QuizDefinitions` | `QuizId`, `Title`, `Description`, `DurationMinutes`, `TotalMarks`, `PassMark`, `Randomize`, `CategoryConfigJSON`, `Version`, `Status`, `CreatedBy`, `CreatedAt`, `UpdatedAt` | `QuizId` | `CategoryConfigJSON`: `[{ category, questionCount, weight }]`. `Status`: `draft` / `active` / `archived`. Editing an active quiz increments `Version`; old versions remain for in-flight attempts. |
| `QuizSections` | `SectionId`, `QuizId`, `SectionLabel`, `Type`, `Weight`, `QuestionCount`, `Order` | `SectionId` | Section within a quiz (e.g. Python L2: MCQ 20 + Code 2 + Trace 3 + Bonus 5 = 25). `Type`: `mcq` | `code_completion` | `output_trace` | `essay` | `practical`. |
| `QuizQuestions` | `QuestionId`, `CourseId`, `SectionId`, `Type`, `Category`, `Text`, `OptionsJSON`, `BlanksJSON`, `CorrectOptionIndex`, `ExpectedAnswerJSON`, `Points`, `Active`, `CreatedAt`, `UpdatedAt` | `QuestionId` | **Course-owned.** Questions are created in a course's bank (`CourseId`), not tied to a single quiz. A quiz assembles them via `CourseQuizzes`. `Type`: `mcq_single` | `code_completion` | `output_trace` | `essay` | `practical`. Correct answer **never** leaves the server. |
| `QuizVariants` | `VariantId`, `QuizId`, `VariantLabel`, `QuestionSelectionJSON`, `isActive`, `CreatedAt`, `UpdatedAt` | `VariantId` | Model A / Model B / Variant A / Variant B per quiz. `QuestionSelectionJSON` = `[{ questionId, pointsOverride? }]`. Each student gets one variant. |
| `CourseQuizzes` | `Course`, `QuizId`, `QuestionSelectionJSON`, `CategoryWeightsJSON`, `PassMarkOverride`, `DurationOverride`, `Active`, `CreatedAt`, `UpdatedAt` | (`Course`,`QuizId`) | Assembles a quiz from the course-owned question bank. `QuestionSelectionJSON` = `[{ questionId, pointsOverride? }]`; blank = all active questions. One quiz per course binding; each course keeps its own question set + weights/pass mark/timer. |
| `ExamAttempts` | `AttemptId`, `QuizId`, `Version`, `Course`, `Round`, `ApplicantName`, `Phone`, `NationalId`, `Mode`, `StartedAt`, `DeadlineAt`, `SubmittedAt`, `Score`, `MaxScore`, `PassMark`, `Passed`, `Status`, `GradedBy`, `GradedAt`, `Notes`, `AnswersJSON` | `AttemptId` | One row per submitted attempt. `Mode`: `auto` / `manual`. `Status`: `submitted` / `graded` / `expired` / `void`. Written on submit (never on start — see Section 6). |
| `Certificates` | `CertificateId`, `NationalId`, `StudentName`, `Course`, `Round`, `IssuedAt`, `IssuedBy`, `Status`, `TemplateVersion` | `CertificateId` | `Status`: `issued` / `revoked`. Issued only after a finalized round with a Pass. One active certificate per (`NationalId`,`Course`,`Round`). |

### 3.2 Existing settings tabs — changes

| Tab | Change |
|-----|--------|
| `RoundSettings` | **JSON change, not a column.** The tab is `Round, UpdatedAt, UpdatedBy, SettingsJSON` — settings live in one JSON blob. Add a `minTotal` key to `RoundSettings` type + `validateRoundSettings` + `DEFAULT_ROUND_SETTINGS` (`0` = disabled). Existing rows need no migration: the validator defaults a missing key to `0`. Keep `quizMin`/`projectMin` as the Final Quiz / Final Project minimums; labels become "Min Final Quiz" / "Min Final Project". |
| `SystemUsers` | No schema change. Role checks only. |
| `ActivityLog` | Extend the accepted `Type` set with `quiz-create`, `quiz-update`, `exam-submit`, `certificate-issue`, `certificate-revoke`. Keep the existing 5 types. Feed still excludes phones/IDs. |
| `FinalizedRounds` | No schema change. Add `minTotal` to the frozen `WeightsJSON` snapshot so post-finalize display uses the same rule that produced the row. |
| `InterviewAssignments` | No schema change. Course scope remains normalized. |

### 3.3 Main spreadsheet changes

| Tab | Change |
|-----|--------|
| `Form_Responses_1` | **National ID is already form-owned** — verified live header `National ID` at index 4 (5th column). No computed column needed. `lib/roundData.ts` already resolves it by header (`h === "id" || h.includes("national")`). Computed columns remain on-demand (`Interview`, `Round`, `Final Status`). Never overwrite a form-owned column. |
| Round tabs | **National ID is already present** — allocation copies `baseHeaders.slice(0, 14)`, which includes `National ID` at index 4, and the live `test1` tab already has it. **No append migration is needed.** New rooms: rename permanent grade headers to `Final Project` / `Final Quiz` and default `Day 1` to `Not Present`. Existing rooms: do not rename the tab; treat `Project`/`Quiz` as display aliases (substring matchers already resolve both). |
| Row values | Day cells default to `Not Present`; Task cells empty; quiz/project/bonus numeric. Legacy `Absent` and empty values remain readable as absence. |

### 3.4 New pure modules and IO modules

| Concern | Pure (client-safe) | IO (server-only) |
|---------|--------------------|------------------|
| Course config | `lib/courseConfig.ts` — types, defaults, normalization, interview-required resolution | `lib/courseConfigStore.ts` — ensure tab, read, upsert, invalidate |
| Quiz bank | `lib/quizBank.ts` — types, validation, category/points math, deterministic selection seed | `lib/quizBankStore.ts` — CRUD + versioning, ensure tab, cache |
| Course↔quiz binding | `lib/courseQuiz.ts` — weights/pass-mark resolution | `lib/courseQuizStore.ts` |
| Exam grading | `lib/examGrading.ts` — grade a submitted answer set against pinned questions, score, pass | — |
| Exam token | `lib/examToken.ts` — payload type + HMAC sign/verify (Node `crypto`; server-only) | — |
| Certificates | `lib/certificates.ts` — eligibility, ID format, status | `lib/certificatesStore.ts` |
| Round rules | Extend `lib/roundSettings.ts` + `lib/classroomStatus.ts` + `lib/grading.ts` | Extend `lib/roundSettingsStore.ts` |
| Student identity | Extend `lib/studentCareer.ts` with `nationalId` key + fallback resolution | Extend `app/(dashboard)/student/actions.ts` |

**Cache/invalidation matrix (new):**

| Store | Cache | Invalidator | Called after |
|-------|-------|-------------|--------------|
| `courseConfigStore` | module TTL + `cache()` | `invalidateCourseConfigCache()` | course upsert/seed |
| `quizBankStore` | module TTL + `cache()` | `invalidateQuizBankCache()` | quiz/question write |
| `courseQuizStore` | module TTL + `cache()` | `invalidateCourseQuizCache()` | binding write |
| `certificatesStore` | module TTL + `cache()` | `invalidateCertificatesCache()` | issue/revoke |
| `roundSettingsStore` | existing | existing | existing |

---

## 4. Migrations

There is no migration framework. Use **idempotent, dry-runnable** functions in
`lib/migrations/*.ts` plus a thin CLI in `scripts/migrations/` that prints a
plan before writing. Every migration must be safe to run twice.

| ID | Migration | Behavior | Rollback |
|----|-----------|----------|----------|
| M0 | Environment/link inventory | Create `docs/data-sources.md` with env var names (`MAIN_SPREADSHEET_ID`, `SETTINGS_SPREADSHEET_ID`), owner, live/fake purpose. **Do not commit IDs or links containing secrets.** User supplies the missing live/fake links. | Delete doc |
| M1 | Ensure new settings tabs | `ensureTab` + header write for `Courses`, `QuizDefinitions`, `QuizSections`, `QuizQuestions`, `QuizVariants`, `CourseQuizzes`, `ExamAttempts`, `Certificates`. Add names to `SYSTEM_TAB_KEYS`. | Tabs are additive; leave in place |
| M2 | `RoundSettings.minTotal` | **JSON key only** — no column write. Ship the new `RoundSettings` type/validator/default; existing `SettingsJSON` rows parse with `minTotal: 0`. Optional: rewrite rows to embed the key (not required). | Revert code default |
| M3 | Round-tab `National ID` | **No-op / verification only.** Live `Form_Responses_1` and `test1` both already carry `National ID`; allocation copies it. Migration verifies each non-finalized round has the column and reports any that don't. No append. | n/a |
| M4 | Attendance normalization | No blanket rewrite. Read path maps `""`/`Absent` → `Not Present`; new writes use `Not Present`. Optional dry-run report of cells that would change. | Read path already backward-compatible |
| M5 | Interview vocabulary | Canonical values become `Approved`/`Rejected`/`Waitlist`; read path maps legacy `Pass`→`Approved`, `Reject`→`Rejected`. Write path uses new values. Optional batch rewrite after one release of dual-read. | Dual-read supports old values |
| M6 | Course seeding | On first `Courses` read, insert unique normalized courses from `Form_Responses_1` with `InterviewRequired=TRUE`. | Delete seeded rows |
| M7 | Finalized-round weights | Backfill `minTotal: 0` into stored `WeightsJSON` when absent. | Remove key |

**Migration operating rules:**
- Read the live spreadsheet ID from env; never hardcode.
- Take a named backup/version or export the affected tab before M3/M5.
- Batch writes through the write queue; chunk ≤ 100 rows.
- Print a diff summary (rows scanned, rows changed, unmatched IDs) and require
  a `--write` flag to commit.
- Never run a migration while a dev server is mid-write; coordinate via
  `.ai-sync/ACTIVE_STATE.md`.

---

## 5. Area-by-area plan

### Area 1 — Google Sheets as the standalone source of truth (no fake mirror)

**Goal:** The website reads new form submissions immediately from the live
sheet. Confirmed 2026-12-02: the two spreadsheets are the live **main** and
**settings** databases; there is no separate fake-data mirror.

**Current:** Reads are per-request/cached with TTL; env IDs match the two live
files. Recorded in `docs/data-sources.md`.

**Design:**
- Keep the form as the writer. The site never owns `Form_Responses_1` rows.
- `docs/data-sources.md` documents purpose, env var, owner, and the rule that
  live IDs stay in `.env.local` (public repo; never commit IDs/links).
- Add a startup/health check (`lib/dataSourceHealth.ts`) that compares headers
  between the configured main sheet and the expected contract, and surfaces a
  dashboard chip when a required column is missing.
- If a demo mirror is ever needed later, it must share tab names/headers and be
  seeded with a sanitized generator in `%TEMP%` (never copy live PII).
- "Read immediately" means: no daily snapshot and no manual sync. Keep the
  existing TTL caches but ensure `Form_Responses_1` reads are short-TTL and
  invalidated after writes. Add a "Refresh" affordance where a page can show
  stale data.
- **Form independence (voice 09:07):** the Google Form must keep working
  *outside* the system — openable and editable directly in Google, receiving
  submissions even if the site is down ("the system may fall at any moment").
  The app is therefore strictly a **reader/writer of the sheet, never a
  prerequisite for the form**: no code path may make submission depend on the
  site, and any service-account change must not touch form permissions.

**Role gates:** Data-source docs are for maintainers; no runtime role.

**Edge cases:** missing `SETTINGS_SPREADSHEET_ID` (hard fail, never fall back);
renamed form headers; extra form columns.

**Tests:** header-contract unit test; cache TTL/invalidation test; manual
smoke against both live spreadsheets.

**Dependency:** none — links confirmed 2026-12-02.

---

### Area 2 — Quiz/question-bank management

**Goal:** `system_admin`/`admin` can create question banks, categories, and
course-bound quizzes; share one quiz across courses with per-course weights,
counts, points, randomization, timer, total marks, and pass marks.

**Current:** none in-system. Only external form-score sync.

**Design:**
- Admin-only routes: `/quizzes` (list), `/quizzes/new`, `/quizzes/[quizId]`
  (edit questions/categories/bindings). `system_admin` and `admin` only;
  instructors see assigned quizzes read-only (needed to launch exams).
- Question bank is per quiz. Sharing = bind the same `QuizId` to multiple
  courses via `CourseQuizzes`.
- **Course-ending quiz design:** the course-ending quizzes supplied by the user
  (Python quizzes 1–4, SQL exam, model answers) are the same quiz design that
  interview quizzes reuse. One `QuizDefinitions` row per quiz (TotalMarks,
  PassMark, DurationMinutes, Randomize) + one `QuizQuestions` row per question
  (category, text, type, options, correct index, points). Interview quizzes
  share this exact structure — no separate interview-quiz schema. Correct
  answers are stored server-side; correct answers never leave the server.
- **Quiz sections** (reflected in real quizzes: Python L2 has MCQ 20 + Code
  2 + Trace 3 + Bonus 5 = 25): `QuizSections` holds per-section weight and
  question set. Section types: `mcq`, `code_completion`, `output_trace`,
  `essay`, `practical`. Section weight sums contribute to `TotalMarks`.
- **Question types** (`QuizQuestions.type`):
  - `mcq_single` — `OptionsJSON` (string[], 1-based display), `CorrectOptionIndex` (0-based). Correct answer never leaves the server.
  - `code_completion` — `BlanksJSON` `[{blankIndex, expectedAnswer}]`; the UI renders `______` per blank.
  - `output_trace` — `ExpectedAnswerJSON` is the exact console output (e.g. `"8 | 11"`).
  - `essay` — `ExpectedAnswerJSON` holds the model answer / rubric.
  - `practical` — `ExpectedAnswerJSON` holds the expected code fix / circuit analysis.
- `CategoryConfigJSON` defines category names, how many questions to draw, and
  the category weight. `QuizQuestions.Points` defines relative weight inside a
  category. **Resolution rule:** category raw points are scaled to
  `weight × TotalMarks`; question points split that category's marks. This
  makes "category weights + per-question points + category count" coherent.
- Random selection: seeded deterministic RNG (`lib/quizBank.ts`) from a seed in
  the signed exam token; the same seed reproduces the same question set for
  grading.
- **Quiz variants** (Models A/B/C/D, Variants A–D): `QuizVariants` holds
  `VariantLabel`, `QuestionSelectionJSON` (which `QuestionId`s are included),
  `isActive`. One quiz can have many variants; each student gets one variant.
- Versioning: editing an `active` quiz increments `Version`; old question rows
  remain. In-flight attempts pin the version in the token. Archived quizzes
  cannot be launched.
- Validation: at least one category; `questionCount` ≤ available active
  questions; `sum(weights)` normalized to 100; `TotalMarks > 0`;
  `0 ≤ PassMark ≤ TotalMarks`; `DurationMinutes` 1–240; no duplicate question
  text within a quiz.
- UI: category builder, question editor (MCQ options + correct index + points),
  live preview of total/pass math, course binding matrix, duplicate-quiz action
  (new `QuizId`, same questions), archive (never hard-delete an active quiz).

**Role gates:** create/update/archive = `system_admin`/`admin`. Launch = staff
with interview scope (Area 3). Read-only preview = instructor/coordinator.

**Edge cases:** active quiz edited mid-exam; question removed while pinned;
weights not summing to 100; pass mark > total; shared quiz with different
pass marks; empty category; duplicate submission; variant with no questions.

**Tests:** `lib/quizBank.test.ts` (validation, selection determinism, category
marks, total/pass), `lib/courseQuiz.test.ts` (weight resolution/sharing),
role-gate integration tests, E2E create→bind→launch.

**Dependency:** Area 1 (settings file), Area 5 (identity for attempts).

---

### Area 3 — Interviews: timed in-system exam or manual grading

**Goal:** Staff launch an exam or grade manually; applicants provide Name,
Phone, National ID; auto-grade and auto-approve/reject on finish; page uses
Approved/Rejected/Waitlist with yellow Waitlist; approved stay listed until
allocated.

**Current:** Manual status + external score sync. Page admits admin/instructor
only. Vocabulary is Pass/Reject/Waitlist.

**Design:**
- **Launch surface:** a staff-authenticated exam console at
  `/interviews/exam` (or a tab inside Interviews). Staff selects course → quiz
  → mode (`auto` or `manual`) → hands the device to the applicant (kiosk mode).
  No public unauthenticated exam URL. Instructors/coordinators can launch when
  their `InterviewAssignments` scope matches the course/university/faculty.
- **Identity gate:** before start, require and validate Name, Phone, National
  ID using `lib/validators.ts`. Resolve the matching `Form_Responses_1` row by
  National ID, then phone fallback. If no match, allow a "walk-in" attempt but
  flag it for staff review; never silently write to the wrong applicant.
- **Auto mode:** start returns questions + server deadline from a signed token.
  Submit grades server-side, writes one `ExamAttempts` row, then sets the
  applicant's interview verdict: pass → `Approved`; fail → `Rejected`.
  Waitlist remains a staff decision.
- **No-show (voice 09:07):** an applicant who never starts or never submits
  gets **no verdict write** — the row stays in Interviews as pending (staff
  decides later: retry, reject, or waitlist). Never auto-`Rejected` for absence.
- **Who may open the exam (voice 09:07):** instructor **and** coordinator, plus
  admins — both run the kiosk on their device.
- **Manual mode:** staff enters a score/marks and a verdict; writes an
  `ExamAttempts` row with `Mode=manual`, `GradedBy`, `GradedAt`, and updates the
  applicant verdict.
- **Status vocabulary:** canonical `Approved` / `Rejected` / `Waitlist`.
  Backward-compatible read maps `Pass`→`Approved`, `Reject`→`Rejected`.
  Allocator/UI labels change to Approved/Rejected/Waitlist. Keep the amber
  Waitlist styling.
- **Visibility rule:** a row stays in Interviews until `Round` is non-empty.
  Already true; add a regression test.
- **Per-course toggle:** if `Courses.InterviewRequired = FALSE`, the sync sets
  the applicant's interview verdict to `Approved` with an audit note (or a
  distinct `Not Required` value). Recommendation: `Approved` + note, so the
  allocation contract stays "Approved only". Do **not** set a round Pass.
- **Coordinator access:** allow coordinator to launch/grade exams for their
  assigned scope, but keep bulk triage/system-wide status edits
  admin/system_admin.

**Exam engine details:** see Section 6.

**Role gates:** launch = instructor/coordinator scoped + admins; manual grade =
scoped staff; bulk status = `system_admin` (existing); question bank = admins
only.

**Edge cases:** duplicate attempt, refresh/back, clock skew, late submit,
expired token, question edited mid-exam, no matching application, phone/ID
mismatch, waitlist after auto-fail, applicant already allocated.

**Tests:** `lib/examGrading.test.ts`, `lib/examToken.test.ts` (sign/verify/
expiry/tamper), identity-resolution tests, E2E launch→answer→submit→Approved,
manual grade E2E, Waitlist color/visibility E2E.

**Dependency:** Areas 2 and 5.

---

### Area 4 — Round allocation

**Goal:** `system_admin` only; only Approved applicants; filter by date range,
multiple faculties, multiple universities; custom round name.

**Current:** Filters and custom name exist. Gate is admin+system_admin. Action
trusts the client payload.

**Design:**
- Change `allocateToRoundAction` gate to `session.user.role === "system_admin"`.
- Re-read `Form_Responses_1` server-side for every submitted row number and
  verify: `Interview` ∈ {`Approved`,`Pass`} (legacy), `Round` empty, course not
  finalized, round name valid. Reject the whole batch with a row-level error
  report if any row fails — never partially allocate silently.
- Preserve the "preview 50, apply to full filtered set" behavior.
- Round name validation: non-empty, not a system tab (`isSystemTab`), not an
  existing finalized round, no leading/trailing whitespace, length limit.
  Allow creating a new round or appending to an existing non-finalized round.
- Date filter uses `lib/interviewFilter.ts` (single filter implementation).
  Multi-faculty/university filters already exist; keep them and add tests for
  comma-separated scope.
- After allocation: write `Round`, copy rows, default Day 1 = `Not Present`,
  emit `dashboard-update` scope `allocate`, log `ActivityLog`, invalidate
  `Form_Responses_1` + round tab.

**Role gates:** action + page: `system_admin` only for the allocate button.
Admins may still view triage but cannot allocate. Update the sidebar/UI copy.

**Edge cases:** selected row no longer Approved; row already allocated; round
finalized between filter and click; duplicate round name; concurrent
allocation (write queue); very large batch (queue chunks).

**Tests:** unit eligibility predicate; action integration with mocked sheet
rows; E2E system_admin allocates, admin cannot; regression: allocated rows
leave Interviews.

**Dependency:** Area 3 (Approved vocabulary), Area 6 (row defaults).

---

### Area 5 — Student profiles keyed by National ID

**Goal:** A profile aggregates personal/academic data, applications,
acceptances/rejections, interview + course grades, pass/fail history, and
certificates.

**Current:** Modal joined on normalized phone; no certificates; no dedicated
profile route.

**Design:**
- **Identity resolution order:** normalized 14-digit National ID from the
  round row → `Form_Responses_1` lookup by National ID → phone fallback. If
  multiple applications share an ID, merge and show a data-quality warning; if
  an ID conflicts with a phone match, prefer the ID and flag the conflict.
- Extend `StudentCareer`:
  - `nationalId`, `email` (search-only), `personal` (birthdate/gender/
    governorate from `validateEgyptianNationalId`).
  - `applications[]` with course, timestamp, interview verdict, round, final
    status.
  - `enrollments[]` with attendance summary, task sum, final project, final
    quiz, total, round status, finalized flag.
  - `certificates[]` from `Certificates`.
  - `history[]`: chronological derived events (application, interview,
    allocation, finalize, certificate) — derived, not stored.
  - `summary`: applications, approvals, rejections, waitlist, rounds, course
    passes/fails, certificates.
- **Dedicated page:** `/students/[nationalId]` (server component) with role
  scope: `system_admin`/`admin` all; instructor/coordinator only students in
  their assigned rounds/courses. Keep the modal as a quick view that links to
  the full page.
- **PII:** National ID is a URL key, so do not render it in the page title or
  logs. Use an opaque route token or accept the ID in the URL but redact it in
  UI. Recommendation: route by a signed opaque token (`/students/view?t=...`)
  to avoid IDs in browser history/referrers. If that is too heavy, use the ID
  but set `Referrer-Policy: no-referrer` and never log the path.
- **Certificates:** issue from a finalized round with Pass; store in
  `Certificates`; render in the profile; PDF generation reuses `jspdf` (already
  a dependency). Revoke instead of delete.
- **National ID in round tabs:** M3 appends the ID at the end; reads resolve by
  header. For legacy rows without IDs, fall back to the Form_Responses lookup
  by phone.

**Role gates:** profile read scoped by role; certificate issue =
`system_admin`/`admin` (instructors may request, not issue). PII fields hidden
from non-admins.

**Edge cases:** missing ID, invalid ID, duplicate ID, phone reuse, applicant
with multiple courses, transfer, unfinalized round, revoked certificate.

**Tests:** `lib/studentCareer.test.ts` (ID key, fallback, dedupe, conflicts,
scrubbing), certificate eligibility tests, role-scope tests, E2E profile.

**Dependency:** M3, Area 7 (finalized totals).

---

### Area 6 — Classrooms

**Goal:** New rooms start with Final Quiz and Final Project; staff add/remove
Day/Task/Quiz columns; attendance defaults `Not Present` with
`Excused`/`Present`; tasks support checkmark or numeric max; quizzes support
numeric max.

**Current:** Init headers `Day 1`, `Task 1`, `Bonus`, `Project`, `Quiz`;
allocation/add-day write `Absent`; quiz columns not dynamic; attendance options
include empty + `Absent`.

**Design:**
- **New-room headers:** `Day 1`, `Task 1`, `Bonus`, `Final Project`,
  `Final Quiz`, `National ID`. **Bonus is kept** (locked 2026-12-02) so existing
  grade math and percent-of-max distribution remain coherent.
- **Legacy compatibility:** `Project`/`Quiz` remain display aliases. Do not
  rename existing headers in place; `lib/roundData.ts` substring matching
  already resolves both. Optional M3-style display alias in the UI.
- **Dynamic Quiz columns:** extend `lib/classroomStructure.ts` from
  `"day" | "task"` to `"day" | "task" | "quiz"`. Add `Quiz N` columns after the
  last Task (before permanent columns) with a per-round numeric max. Use the
  existing `MAX_QUIZ`? Recommendation: add `quizColumnMax` to `RoundSettings`
  (default `quizMax`) so every `Quiz N` uses the same ceiling; the permanent
  `Final Quiz` keeps `quizMax`. Add/remove follows the same live-header,
  self-healing numbering pattern as Day/Task. Never remove the permanent Final
  Quiz.
- **Attendance vocabulary:** options `Present`, `Excused`, `Not Present`;
  default `Not Present`. Update:
  - `lib/classroomStatus.ts` `isAbsence` to treat `Not Present` and legacy
    `Absent` as absence. A blank cell means "not recorded" and must NOT count
    as an absence (current behavior) — otherwise unrecorded days would
    retroactively disqualify whole rounds.
  - `classroom-table.tsx` select options and row defaults.
  - `allocateToRound` and `addRoundColumnAction` to write `Not Present`.
  - `roundData.ts` normalization: `""`/`Absent` → `Not Present` for display.
- **Tasks:** existing `taskMode` binary/numeric. Binary renders a checkmark;
  numeric renders a bounded number input (`0..taskMax`). Keep status semantics:
  empty or `"0"` = missing; `Submitted`/non-zero = done.
- **Task integrity flag** (new, per task per student): each task cell can be
  flagged as `ai` (AI-generated) or `copied` (plagiarised/copied) — or left
  unflagged. Implemented as a parallel flag column per task resolved by header
  (`Task N Source`): values `""` | `"ai"` | `"copied"`. The classroom UI renders
  a small chip/badge on flagged task cells (e.g. amber "AI", red "Copied").
  Flags can only be set by staff (`system_admin`/`admin`/assigned instructor)
  via cell edit; they do not change the numeric grade — a flagged task still
  counts toward the grade unless the staff also clears the value. Flags are
  write-through to the sheet, go through the write queue, and invalidate the
  round tab cache. Finalized rounds: flags are frozen with the grade row.
- **Quizzes:** numeric input bounded `0..max`. Final Quiz is the graded gate;
  `Quiz N` columns are numeric and **display-only** (locked 2026-12-02) — they
  feed display totals but never the status/pass rule.
- **Add/remove permissions:** `system_admin`, `admin`, and assigned
  instructor. Coordinators may edit cells but not structure (existing
  behavior). Keep the finalized-round guard.
- **Structure UI:** show `Add Quiz`, `Remove Quiz` alongside Day/Task; confirm
  destructive remove; recompute indices server-side from live headers.
- **Round membership — add / remove / transfer** (spec + voice 12-02; **not
  designed yet — this block is the design**):
  - *Add* — staff pick an `Approved`, not-yet-allocated applicant and append them
    to a round: same row shape as allocation (`Not Present` day cells, empty
    tasks/grades, National ID copied), then write `Round` on the form row so the
    applicant leaves Interviews. Admins + assigned instructor; never a finalized
    round.
  - *Remove* — the existing `kickStudentFromRoundAction` returns the row to the
    interview pool (clears `Round`). It is keyed by **phone** today; re-key by
    National ID with phone fallback (Area 5).
  - *Transfer* — move a student from round A to round B **carrying every grade
    cell** (attendance, tasks, Project, Quiz, Bonus, National ID), resolved by
    header, not by index. Voice 12-02 warns today's move "cancels the grades":
    either copy all values or refuse with an explicit reason — never a
    half-moved row and never silently blanked grades. Exact guard = §12.15.
  - All three: `ActivityLog` entry, SSE `dashboard-update` (scope `kick` /
    `allocate`), invalidate **both** source and destination tabs, run through the
    write queue. Permissions mirror structure edits; coordinators read-only.

**Edge cases:** removing a Quiz with data; adding a column during a write;
duplicate headers; legacy `Project`/`Quiz` columns; finalized rounds; hidden
`National ID` column shifting indices (append-only avoids this).

**Tests:** `lib/classroomStructure.test.ts` for quiz numbering/insert/remove;
`lib/classroomStatus.test.ts` for `Not Present`/`Excused`/`Absent`; E2E add/
remove Day/Task/Quiz; allocation defaults.

**Dependency:** Area 7 (rules), M4.

---

### Area 7 — Course rules and disqualification

**Goal:** Rules = max absences, max missed tasks, min Final Quiz, min Final
Project, min Total. Any failed condition makes the row red and the status
`Disqualified`.

**Current:** No `minTotal`; status engine has no total gate; grades screen uses
default settings and a local total formula.

**Design:**
- Extend `RoundSettings` with `minTotal` (integer ≥ 0; 0 disables).
- Extend `StatusRules` with `minTotal` and `total` in the status input. Order
  of evaluation: absences/tasks → quiz → project → total. A blank total stays
  pending; a graded total below `minTotal` disqualifies. Pass requires all
  gates satisfied.
- **Which total gates `minTotal`:** compare against the same weighted total the
  round will publish. Before finalize the classroom computes it live with
  `computeWeightedTotal` from the round's current weights
  (attendance/task/project/quiz/bonus); at finalize the operator's chosen
  weights replace them and every status is recomputed, so a row can flip. The
  finalize preview must show "N students change status with these weights"
  before writing, and the frozen `WeightsJSON` (incl. `minTotal`) drives the
  read-only Grades view, so screen = sheet after finalize.
- **Single math path:** compute total with `computeWeightedTotal` from
  `lib/grading.ts` using `RoundSettings`-derived weights (`attendancePoints`,
  task multiplier, project/quiz/bonus multipliers). `buildGradeRoundData` must
  accept the same validated weights and return the same total as finalize.
- Fix `grades/page.tsx` to read `getRoundSettings(round)` instead of
  `DEFAULT_SETTINGS`; for finalized rounds use stored `WeightsJSON` + stored
  `minTotal`.
- `lib/dashboardStats.ts` status rules must include `minTotal`; disqualification
  breakdown adds a `total` reason code.
- Row styling: existing disqualified rose row; ensure it triggers on the new
  total gate too. The failing rule must be **visible on the row itself**
  ("Violates: absences ≥ 3"), not hidden behind a tooltip — voice 09:12 asks
  for the rule written next to the student. Keep an accessible label with the
  full list of failed conditions.
- Validation UI: min values bounded by max; minTotal 0–theoretical max; warn
  when minTotal exceeds the maximum achievable (then everyone is disqualified).
- Finalize: store `minTotal` in `WeightsJSON`; the finalized display reads it.

**Role gates:** rule editing = admins + assigned instructor (existing pattern);
coordinators read-only.

**Edge cases:** no grades yet (pending vs fail); bonus excluded from
theoretical max (dashboards); quiz/project blank; total rounding (2 decimals);
legacy rows with `Absent`; finalized rounds.

**Tests:** `lib/roundSettings.test.ts` (`minTotal` validation),
`lib/classroomStatus.test.ts` (all five gates, blank handling),
`lib/grading.test.ts` (rounding), `lib/roundData.test.ts` (screen = sheet),
dashboard histogram percent-of-max excluding bonus.

**Dependency:** Area 6 (vocabulary), M2/M7.

---

### Area 8 — Data Manager + built-in guide

**Goal:** Data Manager shows the full Excel-like dataset and is `system_admin`
only. A built-in guide documents every feature and the end-to-end workflow.

**Current:** Data Manager allows `admin` + `system_admin`; it already provides
raw editing, filters, presets, analysis, and PDF reports. No guide route.

**Design:**
- **Gate:** change `data-manager/page.tsx` to `session.user.role ===
  "system_admin"`; add the same check to every `data-manager/actions.ts`
  mutation (page gate alone is insufficient). Hide the sidebar link for admin.
- **Full dataset:** ensure the tab loader exposes every main + settings tab
  (with system tabs labeled), read-only vs editable clearly marked. Keep the
  existing write queue and cache invalidation. Add a "danger zone" confirmation
  for bulk edits/deletes.
- **Guide:** new `/guide` route, available to all roles (no PII). Content
  sections:
  1. Roles and homes.
  2. Data sources (form; two live files, no fake mirror).
  3. Interviews: triage, exam launch, manual grading, Waitlist.
  4. Allocation (system_admin) and what happens to rows.
  5. Classrooms: Day/Task/Quiz columns, attendance, tasks, grade entry.
  6. Course rules and how Disqualified is computed.
  7. Finalization and grade publication.
  8. Student profiles and certificates.
  9. Quiz bank and course bindings.
  10. Data Manager (system_admin) and safety rules.
  11. End-to-end workflow diagram (form → interview → allocation → classroom
      → finalize → certificate).
- Add `/guide` to `adminLinks`, `instructorLinks`, `coordinatorLinks` (all
  roles). Use static server-rendered content; no new dependency.
- Update `README.md`/`ARCHITECTURE.md` to point at the guide.

**Role gates:** Data Manager = `system_admin` only; Guide = all authenticated
roles.

**Edge cases:** deep links to `/data-manager` by admin (redirect), actions
called directly (reject), guide drift as features ship (make it part of the
phase exit checklist).

**Tests:** page/action gate tests, nav-link filtering test, guide route smoke
test (renders for each role), E2E admin redirected.

**Dependency:** all areas (guide content last).

---

## 6. Exam engine design (Area 3 deep dive)

### 6.1 Why a signed stateless token

The Sheets API quota (~50–60 writes/min/project) cannot absorb per-answer or
per-heartbeat writes for a room of examinees. A conventional `ExamAttempts` row
written at start plus autosave would exhaust quota and make the exam depend on
the queue's latency.

**Design:** start is **read + sign**, submit is **one write**. The attempt is
identified by an HMAC-signed token. No database row exists until submit. This
keeps quota flat (one write per candidate) and removes serverless long-running
timers.

### 6.2 Token payload

```ts
type ExamTokenPayload = {
  v: 1;
  attemptId: string;      // random UUID
  quizId: string;
  quizVersion: number;
  course: string;
  applicant: { name: string; phone: string; nationalId: string };
  startedAt: number;      // epoch ms, server clock
  deadlineAt: number;     // server clock + duration + grace
  seed: string;           // deterministic question selection
  questionIds: string[];  // pinned set, in display order
  nonce: string;          // replay guard
};
```

- Sign with `EXAM_TOKEN_SECRET` (new env var; fallback to
  `NEXTAUTH_SECRET` only if explicitly allowed). Use `crypto.createHmac`.
- Token lives in `sessionStorage` for the attempt; never in a URL.
- **Never include correct answers or question text** in the token. The server
  re-reads pinned questions by ID/version on submit.
- Expiry is enforced from `deadlineAt` + a small network grace (e.g., 30 s).
  Never trust the client clock for the decision; the UI countdown is advisory.

### 6.3 Flow

1. Staff opens the exam console, selects course + quiz (bound via
   `CourseQuizzes`), selects mode.
2. Applicant enters Name/Phone/National ID; server validates and resolves the
   application.
3. Server loads the active quiz version, selects questions deterministically
   from `seed`, computes total/pass, signs the token, and returns sanitized
   questions + `deadlineAt`.
4. Applicant answers in the browser. Optional local autosave to
   `sessionStorage`/`localStorage` keyed by `attemptId` (device-only; no Sheets
   writes).
5. On submit (or timer expiry), the client posts the token + answers to a
   server action/route.
6. Server verifies token, checks deadline, grades against pinned questions,
   computes score/pass, writes **one** `ExamAttempts` row, updates
   `Form_Responses_1` interview verdict, emits dashboard update, logs activity.
7. UI shows result only if policy allows; otherwise "submitted, pending
   review".
8. Duplicate submit: the server checks `ExamAttempts` by `attemptId`; a second
   submit returns the stored result and writes nothing.

### 6.4 Timer and failure modes

| Failure | Behavior |
|---------|----------|
| Refresh / tab close | Token + local answers survive in `sessionStorage`; resume until `deadlineAt`. |
| Late submit | Reject after `deadlineAt + 30 s`; record `Status=expired`, score 0, interview `Rejected` (configurable). |
| Tampered token | 400; no write. |
| Question edited mid-exam | Attempt pinned to `Version`; server grades the pinned version. |
| Quiz archived mid-exam | Attempt still grades; new launches blocked. |
| Double submit | Idempotent by `attemptId`. |
| Sheets write failure | Surface a retryable error; do not show a pass/fail until the write succeeds. Queue with idempotency key `attemptId`. |
| Device handoff | "End session" clears `sessionStorage`; staff confirms before next applicant. |
| Network loss | Answers stay local; retry submit. |

### 6.5 Security

- Staff-authenticated kiosk route only; no public exam URL.
- Validate role + `InterviewAssignments` scope before issuing a token.
- Rate-limit start/submit per session/IP.
- Do not log answers, National IDs, or tokens. Activity log records
  `exam-submit` with attempt id + quiz id only.
- CSRF: server actions/same-origin; if a route handler is used, require the
  session and an origin check.
- Prevent answer leakage: correctness is only in `QuizQuestions` and only read
  server-side after submit.
- One attempt per applicant+quiz+course unless staff explicitly voids the
  previous one; check `ExamAttempts` on start (read) and on submit (write
  guard).

### 6.6 Manual grading path

- Staff selects an applicant/quiz, enters score/marks, verdict, notes.
- Writes `ExamAttempts` with `Mode=manual`, `GradedBy`, `GradedAt`, and updates
  the interview verdict. No token required.
- Same eligibility/scope checks as launch.

---

## 7. National ID re-keying strategy

**Why:** the spec keys student profiles by National ID. Today the only shared
key across `Form_Responses_1` and round tabs is phone, which can change/repeat.

**Plan:**
1. **Resolve the source.** Find the form's National ID column by header
   (`id` / `national`). If absent, create a computed `National ID` column in
   `Form_Responses_1` (never overwrite form-owned data) and populate it from
   the available source (a one-time staff import or manual entry).
2. **Round tabs.** Append a `National ID` column at the end (M3), populated
   from the corresponding form row at allocation time and backfilled for
   existing rows by phone/name matching. Because it is appended after all
   grade columns and resolved by header, Day/Task indices do not shift.
3. **Read path.** `buildStudentCareer` resolves identity in this order:
   round-row National ID → form-row National ID → normalized phone. It never
   merges two different IDs; conflicts surface as data-quality warnings.
4. **Write path.** New allocations copy the ID; new exams capture it; manual
   edits go through validation (`validateEgyptianNationalId`).
5. **Fallback.** Rows without an ID still work via phone but are flagged
   "identity incomplete" in the profile/data-quality widget.
6. **PII.** National IDs are never rendered as columns; profile routes avoid
   raw IDs in URLs/logs (signed token preferred).

**Migration risk:** backfill by phone can mis-merge shared phones. The M3
dry-run must report ambiguous matches and require manual resolution; never
auto-merge ambiguous rows.

---

## 8. Role matrix (target)

| Capability | system_admin | admin | instructor | coordinator |
|------------|:---:|:---:|:---:|:---:|
| Quiz/question bank create/edit/archive | ✅ | ✅ | read-only | read-only |
| Launch exam / manual grade | ✅ | ✅ | ✅ scoped | ✅ scoped |
| Bulk interview status | ✅ | ❌ | ❌ | ❌ |
| Interview triage (view/filter) | ✅ | ✅ | ✅ scoped | exam console only |
| Round allocation | ✅ | ❌ | ❌ | ❌ |
| Classroom cell edits | ✅ | ✅ | ✅ scoped | ✅ scoped |
| Add/remove Day/Task/Quiz columns | ✅ | ✅ | ✅ scoped | ❌ |
| Round membership add/remove/transfer | ✅ | ✅ | ✅ scoped | ❌ |
| Round rule editing | ✅ | ✅ | ✅ scoped | ❌ |
| Finalize / unfinalize | ✅ | ✅ | ❌ | ❌ |
| Student profile (full) | ✅ | ✅ | ✅ scoped | ✅ scoped |
| Certificate issue/revoke | ✅ | ✅ | ❌ | ❌ |
| Data Manager (full dataset) | ✅ | ❌ | ❌ | ❌ |
| Guide | ✅ | ✅ | ✅ | ✅ |
| System users / env settings | ✅ | ❌ | ❌ | ❌ |

Scoped = limited by `assignedRounds` / `InterviewAssignments` and re-checked
server-side.

---

## 9. Phased implementation plan

| Phase | Deliverable | Key files (proposed) | Depends on | Exit gate |
|-------|-------------|----------------------|------------|-----------|
| **P0** | Docs + data-source inventory (links resolved 2026-12-02; **no fake mirror**, two live files) | `docs/data-sources.md`, `.ai-sync/*` | — | Confirmed |
| **P1** | Foundations: new stores/tabs, course config, role gates, `minTotal` schema | `lib/courseConfig*`, `lib/quizBank*`, `lib/courseQuiz*`, `lib/googleSheets.ts` (`SYSTEM_TAB_KEYS`), `lib/roundSettings.ts`, `data-manager/page.tsx`, `interviews/actions.ts` | P0 | Unit tests + gate tests green; no UI regressions |
| **P2** | Classroom truth: Final naming, attendance vocabulary, dynamic Quiz columns, minTotal in status + grading, grades-page fix | `lib/googleSheets.ts`, `lib/classroomStructure.ts`, `lib/classroomStatus.ts`, `lib/roundData.ts`, `lib/grading.ts`, `classroom/*`, `grades/page.tsx`, `lib/dashboardStats.ts` | P1 | Status/grading tests green; screen = sheet; build green |
| **P3** | Identity + profiles + certificates | `lib/studentCareer.ts`, `student/actions.ts`, new `app/(dashboard)/students/[id]`, `lib/certificates*`, `components/student/*` | P2, M3 | Profile tests + role-scope + PDF smoke |
| **P4** | Quiz bank UI + exam engine + manual grading | `app/(dashboard)/quizzes/*`, `app/(dashboard)/interviews/exam/*`, `lib/examToken.ts`, `lib/examGrading.ts`, `lib/quizBank*`, `api`/actions | P1, P3 | Exam E2E + token tamper/expiry tests; quota review |
| **P5** | Allocation hardening + round membership (add/remove/transfer with grades carried) | `interviews/actions.ts`, `round-allocator.tsx`, `lib/interviewFilter.ts`, `classroom/actions.ts` (`kick`/add/transfer) | P4 | system_admin-only E2E + approved-only + batch re-check + transfer keeps grades |
| **P6** | Data Manager gate + full dataset + guide | `data-manager/*`, `app/(dashboard)/guide/*`, sidebar | P2–P5 | Gate tests + guide renders for all roles |
| **P7** | Analytics + hardening | `lib/dashboardStats.ts`, `lib/dashboardOverview.ts`, components | P2–P6 | Percent-of-max excluding bonus; load/SSE checks; production build |
| **P8** | Exam integrity, eligibility, notifications, round scheduling | `lib/notifications/dispatch.ts`, `lib/eligibility.ts` (wired), `lib/quizBankImport.ts` (wired), `lib/examRandomization.ts` (wired), `lib/roundPolicy.ts` (wired), `interviews/actions.ts` (no-show, capacity, scheduling), `app/(dashboard)/interviews/*` (scheduling UI, no-show UI, appeal UI), `app/(dashboard)/quizzes/*` (bulk import UI, insufficient warning, randomization), `lib/certificatePdf.ts` (QR verify page) | P3–P7 | Notification E2E; eligibility E2E; quota review; build green |

**Recommended first coding slice after approval:** **P1** (foundations + role
gates + `minTotal` schema) because it is low-risk, testable, and unblocks
everything. The highest-risk slice (**P4**) starts only after P3 proves the
identity join.

---

## 10. Test matrix

**Runner:** `npm test` (vitest; 25 `lib/*.test.ts` suites currently).
**E2E:** Playwright (add only if the repo adopts it; otherwise use the existing
manual/QA checklist + route smoke tests). Pure-function tests are the primary
safety net.

### 10.1 Unit tests (new/extended)

| Module | Cases |
|--------|-------|
| `lib/courseConfig.test.ts` | normalize courses; interview-required default TRUE; active/inactive; seed dedupe; unknown course fallback |
| `lib/quizBank.test.ts` | category weight normalization; question count bounds; per-question points; total/pass math; deterministic selection from seed; duplicate question text; active-version immutability |
| `lib/courseQuiz.test.ts` | share one quiz across courses; per-course pass/duration/weights; missing binding; archived quiz rejected |
| `lib/examToken.test.ts` | sign/verify round-trip; tamper rejection; expiry; nonce; payload never contains answers |
| `lib/examGrading.test.ts` | all-correct/all-wrong/partial; unanswered; points; scaled category marks; pass boundary; pinned version; late submission |
| `lib/roundSettings.test.ts` | `minTotal` parse/default/validation; min > max rejection; legacy rows default 0 |
| `lib/classroomStatus.test.ts` | five gates; `Not Present`/`Excused`/`Absent`/empty; blank quiz/project/total pending; pass boundary; total rounding |
| `lib/grading.test.ts` | weighted total with minTotal; 2-decimal rounding; bonus exclusion in theoretical max (dashboard helper) |
| `lib/classroomStructure.test.ts` | `Quiz N` numbering; insert after last task; remove highest; never remove permanent Final Quiz; duplicate self-heal |
| `lib/classroomStructure.test.ts` (flags) | task source flag set/clear per student; flag persists to sheet column; finalized freeze |
| `lib/roundData.test.ts` | Final Project/Final Quiz + legacy Project/Quiz; National ID header; attendance normalization; grade order |
| `lib/studentCareer.test.ts` | National ID key; phone fallback; duplicate/conflict; certificates; summary counts; PII scrub |
| `lib/certificates.test.ts` | eligibility only on finalized Pass; duplicate active; revoke; ID format |
| `lib/interviewFilter.test.ts` | Approved/Rejected/Waitlist aliases; date/faculty/university filters; fail-open timestamps |
| `lib/dashboardStats.test.ts` | minTotal reason; percent-of-max excludes bonus; finalized weights snapshot |
| `lib/cacheInvalidation.test.ts` | every new store invalidator wired |
| `lib/notifications/dispatch.test.ts` | WhatsApp/Email dispatch using templates; delivery/retry on failure; rate limiting |
| `lib/eligibility.test.ts` | auto eligibility (college/year/age) from National ID; auto-reject/flag ineligible |
| `lib/quizBankImport.test.ts` | Excel-row parsing + required-field validation + shortage summary (wired) |
| `lib/examRandomization.test.ts` | seeded per-candidate question + option order randomization (wired) |
| `lib/roundPolicy.test.ts` | round capacity + status transitions (No-show/Retake/Appeal) (wired) |
| `lib/notifications/templates.test.ts` | template rendering for interview/acceptance/rejection/round allocation |

### 10.2 Integration/action tests

| Surface | Cases |
|---------|-------|
| `interviews/actions.ts` | allocate = system_admin only; rejects non-Approved/already-allocated/finalized; re-reads server rows; batch error report; audit + SSE |
| `classroom/actions.ts` | add/remove Day/Task/Quiz auth (admin/instructor scoped); finalized guard; `Not Present` defaults; cache invalidation |
| `classroom/actions.ts` (membership) | add → writes `Round` + `Not Present` row; kick → clears `Round`, back to pool; transfer → every grade cell copied by header, finalized rounds refused, **both** tabs invalidated, audit + SSE |
| `grades/actions.ts` | finalize uses `computeWeightedTotal` + `minTotal`; stored weights; unfinalize clears status; grades page reads round settings |
| `data-manager/actions.ts` | every mutation system_admin-gated; queue used; audit |
| `student/actions.ts` | profile scope; ID resolution; PII scrub |
| `exam` route/action | role + assignment scope; token issue; submit idempotency; write failure; expiry |
| `quizzes` actions | admin/system_admin only; version bump; archive; share |
| `interviews/actions.ts` (notifications) | dispatch WhatsApp/Email on interview scheduled, decision (approved/declined/waitlist), round allocation |
| `interviews/actions.ts` (no-show) | mark no-show for missed deadline; Waitlist→Approved promotion when seat opens |
| `interviews/actions.ts` (scheduling) | round date/time slot creation; capacity per round/course; fill-rate tracking |
| `quizzes/actions.ts` (bulk import) | Excel import using quizBankImport; duplicate detection; per-category shortage report |
| `quizzes/actions.ts` (randomization) | wire seeded per-candidate question + option order into exam/quiz selection |
| `interviews/actions.ts` (screen-change) | screen-change detection during quiz; flag attempts with excessive switches |

### 10.3 E2E / smoke scenarios

1. system_admin creates a quiz → binds two courses with different weights →
   launches an exam → applicant passes → interview shows Approved.
2. Applicant fails → Rejected; staff moves to Waitlist (yellow); row stays
   until allocated.
3. Manual grading sets a verdict.
4. system_admin allocates Approved rows with date + multi-faculty/university
   filters and a custom round name; rows leave Interviews and appear in
   Classroom with `Not Present`.
5. admin cannot allocate; admin cannot open Data Manager; system_admin can.
6. Instructor adds a `Quiz 2` column, a Day, a Task; removes the highest;
   cannot remove the last Day/Task/Final Quiz.
7. Set `minTotal`; a row below it renders red + Disqualified; a row above
   stays Active/Pass.
8. Finalize a round; Grades shows stored weights + minTotal; certificate
   issues on Pass; profile shows it.
9. Guide renders for all four roles; nav link present.
10. Exam timer expiry auto-submits; refresh resumes; duplicate submit is
    idempotent.
11. Round membership: an `Approved` applicant is added to a round (leaves
    Interviews, arrives `Not Present`); an allocated student is transferred
    round A → round B with **every grade cell intact**, `Round` updated, both
    tabs refreshed; kick returns a student to the interview pool.
12. Staff flags a student's `Task 2` as `ai` / `copied`; the classroom cell
    renders a chip; clearing the flag removes it; finalized rounds freeze flags.
13. Staff creates an interview Round with date/time slots + capacity; an
    applicant books a slot; when capacity fills, further applicants are
    waitlisted.
14. Applicant misses exam deadline → marked No-show; staff promotes a
    Waitlisted applicant to Approved when a seat opens.
15. Staff bulk-imports questions from Excel into a course question bank;
    categories with fewer active questions than `questions_to_pick` show an
    insufficient-question warning.
16. Staff launches an auto-graded exam; each applicant receives a different
    question order and shuffled options; screen changes during the exam are
    counted and flagged.
17. Admin rejects an applicant; applicant and staff receive WhatsApp/Email
    notification with the decision reason.
18. Staff verifies a certificate via QR code; the verification page shows
    student name, course, and result without exposing National ID.

### 10.4 Non-functional checks

- Sheets quota: count writes per exam submit (=1), per allocation batch
  (queue), per structure edit.
- Cache invalidation after every new writer.
- No National ID/phone/token in logs or URLs (where avoidable).
- Production build:
  `NODE_OPTIONS='--max-old-space-size=4096' npx next build --webpack`
  with no dev server holding `.next/`.

---

## 11. Risks and mitigations

| Risk | Impact | Mitigation |
|------|--------|------------|
| Sheets write quota during exams | Failed submissions | Stateless token: one write per submit; queue + idempotency; no autosave to Sheets |
| No transactions across tabs | Partial writes (attempt row written, verdict not) | Write attempt first, then verdict; mark `Status=graded` only after both; reconciliation job in Data Manager |
| National ID backfill mis-merge | Wrong profile | Dry-run + ambiguous-match report; never auto-merge; phone fallback flagged |
| Renaming classroom headers breaks old rooms | Wrong grades | Append-only changes; substring aliases; keep legacy headers readable; M3 dry run |
| `minTotal` makes everyone fail | Operational surprise | Validation warning when min > achievable max; default 0; preview count before save |
| Coordinate role creep | Privilege escalation | Server-side gate tests for every action; UI is advisory only |
| WhatsApp/Email provider down | Notifications not delivered | Queue + retry; fallback to in-app notification badge; admin alert |
| Eligibility check rejects valid applicant | Applicant unable to apply | Manual override by admin; audit log shows reason |
| Bulk Excel import malformed | Questions not imported | Row-level error report; valid rows imported, invalid rows listed |
| Screen-change detection false positive | Legitimate student flagged | Threshold-based (multiple rapid switches); staff review before action |
| QR code certificate tampered | Fake certificates | Signed verification token; verify against backend, not just QR text |
| Round capacity exceeded | Over-enrollment | Capacity check at allocation time; waitlist auto-promotion |
| Screen-change detection false positive | Legitimate student flagged | Threshold-based (multiple rapid switches); staff review before action |
| Exam token leakage | Answer/identity exposure | No answers in token; sessionStorage; short expiry; no URL; no logs |
| Quiz edited mid-exam | Unfair grading | Version pinning; active quiz edits create a new version |
| Header contract drifts | Wrong/stale reads | Header-contract health check; `docs/data-sources.md` |
| Large `AnswersJSON` cell | Cell limit | Cap question count (e.g., 100); compact JSON; store only selected indexes |
| Guide drifts from features | Confused staff | Guide update is a phase-exit checklist item |
| Concurrent agents editing the same files | Conflicts | `.ai-sync` handshake; small phases; re-read before edit |

---

## 12. Open decisions / blockers

**Locked (2026-12-02):**

- **Data sources** — the two live files (main + settings) are enough. **No
  separate fake-data mirror.** User-supplied links matched existing
  `.env.local` values; recorded in `docs/data-sources.md` with IDs redacted.
- **Bonus column** — **keep** in new classrooms (grade continuity; percent-of-
  max unchanged).
- **Multiple classroom quizzes (`Quiz N`)** — **display-only**; only the Final
  Quiz gates status/pass.
- **Exam access** — **staff-authenticated kiosk**; no public exam URL / PII
  surface.

**Resolved decisions (locked 2026-12-03):**

5. **Coordinator triage.** RESOLVED (2026-12-03): exam console + assigned scope
   only — coordinators launch/grade exams within their `InterviewAssignments`
   scope; they do **not** see the full applicant list.
6. **Interview vocabulary migration.** RESOLVED (2026-12-03): dual-read forever
   in the read path (`Pass`→`Approved`, `Reject`→`Rejected`); write path uses
   new values; batch rewrite to `Approved`/`Rejected` after P5.
7. **No-interview courses.** RESOLVED (2026-12-03): auto-set `Interview=Approved`
   on sync with an audit note — allocation contract stays "Approved only".
8. **Certificates.** RESOLVED (2026-12-03): profile + internal PDF first;
   public verification page deferred (decision §12.4 optional `VerificationCode`).
9. **Question types.** RESOLVED (2026-12-03): MCQ + true/false first;
   multi-select/free-text deferred via `QuizQuestions.Type` enum.
10. **E2E tooling.** RESOLVED (2026-12-03): vitest + manual QA; no Playwright
    dependency added.

**Raised by the original voice notes (2026-11-26), re-checked 2026-12-02:**

11. **A third "play" spreadsheet.** REJECTED (2026-12-03). User said "no — it's not your business; it's the main one (I'll exchange it in the end)." Locked decision stands: main + settings only, no scratch/spreadsheet mirror.
12. **Bonus at classroom creation.** RESOLVED (2026-12-03): Bonus **is present
    at creation** — new-room headers are `Day 1, Task 1, Bonus, Final Project,
    Final Quiz, National ID` (locked 2026-12-02 to keep Bonus).
13. **Question-bank ownership.** RESOLVED (2026-12-03): **course-owned.** User:
    "the feeding will be questions and then give me the option to assemble quiz."
    Questions are created in/owned by a course; a quiz is then assembled from
    that course's question bank. `QuizQuestions` gains `CourseId`; `CourseQuizzes`
    assembles via `QuestionSelectionJSON` (question set + per-course weights)
    instead of binding a single pre-made quiz to many courses.
14. **Attendance options.** RESOLVED (2026-12-03): **three states** — Present /
    Excused / Not Present (default `Not Present`; `Absent` kept as legacy alias
    in reads). Matches spec.
15. **Transfer guard.** RESOLVED (2026-12-03): **(c) with (b) underneath** —
    confirm listing exactly what will be copied, and every grade cell is always
    carried; never lose grades, never half-move a row.

16. **Course-ending quizzes = interview quiz design.** RESOLVED (2026-12-03).
    The supplied course-ending quizzes (Python 1–4, SQL exam, model answers) use
    one `QuizDefinitions` row + one `QuizQuestions` row per question; interview
    quizzes reuse this exact structure — no separate interview-quiz schema.
    Answer keys live server-side in `QuizQuestions.CorrectOptionIndex`; correct
    answers never leave the server.

17. **Task integrity flag (ai / copied).** RESOLVED (2026-12-03). Each task cell
    can be flagged `ai` or `copied` per student via a parallel `Task N Source`
    column (`"" | "ai" | "copied"`). Flags do not alter the numeric grade; staff
    set them by cell edit; they render as chips/badges in the classroom UI,
    go through the write queue, and freeze with finalized rows.

**P8 — In progress (2026-12-08):**

18. **WhatsApp/Email Notifications.** Delivery provider wiring for
    `lib/notifications/templates.ts`; dispatch on interview scheduled, decision
    (approved/declined/waitlist), round allocation. Templates ready; provider
    credentials/dispatch path to be implemented.
19. **Auto Eligibility Check.** `lib/eligibility.ts` exists as pure helper;
    wire into registration/interview flow to validate college/academic year/age
    from National ID and auto-reject/flag ineligible applicants.
20. **Bulk Excel Question Import.** `lib/quizBankImport.ts` exists as pure
    helper; wire into quizzes UI/action for bulk import with duplicate
    detection and per-category shortage report.
21. **Insufficient Question Warning.** `get_course_bank_warnings()` exists as
    pure helper; wire into quiz create/assign flow to warn when a category has
    fewer active questions than `questions_to_pick`.
22. **Randomize Questions & Answers per Candidate.** `lib/examRandomization.ts`
    exists as pure helper; wire seeded per-candidate question order + shuffled
    option orders into quiz/exam selection flow.
23. **Screen-Change Detection During Quiz.** `QuizAttempt.screen_changes`
    field exists; wire into quiz/exam UI to detect tab/window switches and flag
    potential cheating.
24. **No-show Status.** `lib/roundPolicy.ts` exists as pure helper; wire into
    interviews actions/UI to mark applicants who miss exam deadline and keep
    them distinct from pending.
25. **Round Scheduling with Slots & Capacity.** `lib/roundPolicy.ts` exists as
    pure helper; wire into interviews actions/UI for date/time slot creation,
    capacity per round/course, and fill-rate tracking.
26. **Retake/Appeal Policy.** `lib/roundPolicy.ts` includes `Retake`/`Appeal`
    status transitions; wire into interviews actions/UI for admin review
    workflow.
27. **Certificate QR Code Verification.** `lib/certificatePdf.ts` already
    renders QR with verification metadata; add public verification page to
    verify QR token without exposing National ID.

---

## 13. Definition of done (per phase)

- [ ] Tests written first; RED evidence captured; GREEN after implementation.
- [ ] `npm test` green.
- [ ] eslint + `tsc --noEmit` clean on touched files.
- [ ] Production webpack build green when `.next/` is free.
- [ ] Role gates enforced in actions, not just UI.
- [ ] Cache invalidators wired + `cacheInvalidation.test.ts` updated.
- [ ] Migration dry-run output reviewed; backup taken; idempotent re-run.
- [ ] `.ai-sync/ACTIVE_STATE.md` updated.
- [ ] `.ai-sync/CHANGELOG.md` prepended.
- [ ] `.ai-sync/ARCHITECTURE.md` updated for routes/tabs/columns/roles/rules.
- [ ] Guide updated if user-facing behavior changed.
- [ ] No secrets/PII added to tracked files or logs.

---

## Appendix A — Proposed tab headers (copy-paste contract)

Settings spreadsheet (new tabs; existing tabs unchanged unless noted):

```
Courses:
Course | DisplayName | InterviewRequired | Active | CreatedAt | UpdatedAt
  Course              exact `Course to Enroll` value (lib/normalizeCourse) and the round-tab link key
  InterviewRequired   TRUE/FALSE text; blank/FALSE = no interview gate

QuizDefinitions:
QuizId | Title | Description | DurationMinutes | TotalMarks | PassMark | Randomize | CategoryConfigJSON | Version | Status | CreatedBy | CreatedAt | UpdatedAt
  Status              draft | active | archived
  Version             increments when an active quiz's questions/categories change; attempts pin it
  CategoryConfigJSON  [{ name, questionCount, weight }] — weights must sum to 100 at save

QuizSections:
SectionId | QuizId | SectionLabel | Type | Weight | QuestionCount | Order
  Type            mcq | code_completion | output_trace | essay | practical
  Weight          section's share of TotalMarks (e.g. Python L2: MCQ 20, Code 2, Trace 3, Bonus 5 = 25)
  QuestionCount   how many questions this section draws
  Order           section display order within the quiz

QuizQuestions:
QuestionId | CourseId | SectionId | Type | Category | Text | OptionsJSON | BlanksJSON | CorrectOptionIndex | ExpectedAnswerJSON | Points | Active | CreatedAt | UpdatedAt
  CourseId      exact `Course` value; questions belong to a course's bank
  Type          mcq_single | code_completion | output_trace | essay | practical
  OptionsJSON   string[] for MCQ (e.g. ["int","String","double","bool"]); CorrectOptionIndex is 0-based
  BlanksJSON    [{ blankIndex, expectedAnswer }] for code-completion (e.g. [{"blankIndex":0,"expected":"in"}])
  ExpectedAnswerJSON exact expected output/text for trace, essay, or practical questions
  Points        relative weight inside its category/section
  Correct answers never leave the server.

QuizVariants:
VariantId | QuizId | VariantLabel | QuestionSelectionJSON | isActive | CreatedAt | UpdatedAt
  VariantLabel   Model A | Model B | Variant A | Variant B
  QuestionSelectionJSON [{ questionId, pointsOverride? }]; which questions this variant includes
  One quiz can have many variants; each student gets one variant.

CourseQuizzes:
Course | QuizId | QuestionSelectionJSON | CategoryWeightsJSON | PassMarkOverride | DurationOverride | Active | CreatedAt | UpdatedAt
  QuestionSelectionJSON [{ questionId, pointsOverride? }]; blank = all active course questions
  CategoryWeightsJSON blank → use QuizDefinitions.CategoryConfigJSON; override sums to 100

ExamAttempts:
AttemptId | QuizId | Version | Course | ApplicantName | Phone | NationalId | Mode | Status | StartedAt | DeadlineAt | SubmittedAt | Score | MaxScore | PassMark | Passed | GradedBy | GradedAt | Notes | AnswersJSON
  Mode                auto | manual
  Status              in_progress | submitted | graded | expired | void
  No Round column     an attempt predates allocation; Course is snapshotted at launch
  AnswersJSON         [{ questionId, chosenIndex, pointsAwarded }]; written once on submit (queue)

Certificates:
CertificateId | NationalId | StudentName | Course | Round | Total | Result | IssuedAt | IssuedBy | Status | TemplateVersion
  Status              issued | revoked
  Total/Result        snapshot at issue time (grades may be re-finalized later)
  (add VerificationCode only if decision §12.4 opts into public verification)

RoundSettings — JSON key only, no column change:
Round | UpdatedAt | UpdatedBy | SettingsJSON
  SettingsJSON keys: taskMode, taskMax, maxAbsences, maxMissedTasks, quizMax,
  quizMin, projectMax, projectMin, minTotal (new; missing = 0 = disabled)
```

## Appendix B — Proposed route map

```
/quizzes                      admin/system_admin list
/quizzes/new                  create
/quizzes/[quizId]             edit questions/categories/bindings
/interviews/exam              staff exam console (launch/manual)
/students/[id]                full student profile (scope-gated)
/guide                        how-to-use guide (all roles)
```

Existing routes unchanged: `/admin`, `/interviews`, `/classroom`, `/grades`,
`/data-manager` (now system_admin only), `/profile`, `/coordinator`.

## Appendix C — File-level change map (indicative)

| Area | Files |
|------|-------|
| Foundations | `lib/googleSheets.ts` (`SYSTEM_TAB_KEYS`), `lib/roundSettings.ts`, `lib/roundSettingsStore.ts`, new `lib/courseConfig*`, `lib/quizBank*`, `lib/courseQuiz*`, `lib/certificates*` |
| Classroom | `lib/googleSheets.ts` (init/allocation), `lib/classroomStructure.ts`, `lib/classroomStatus.ts`, `lib/roundData.ts`, `lib/grading.ts`, `app/(dashboard)/classroom/*`, `lib/dashboardStats.ts` |
| Grades | `app/(dashboard)/grades/page.tsx`, `app/(dashboard)/grades/actions.ts`, `lib/finalizedRounds.ts`, `lib/finalized.ts` |
| Identity | `lib/studentCareer.ts`, `app/(dashboard)/student/actions.ts`, `components/student/*`, new `app/(dashboard)/students/*` |
| Exams | `lib/examToken.ts`, `lib/examGrading.ts`, `app/(dashboard)/interviews/exam/*`, `app/(dashboard)/quizzes/*` |
| Allocation | `app/(dashboard)/interviews/actions.ts`, `app/(dashboard)/interviews/round-allocator.tsx` |
| Data Manager | `app/(dashboard)/data-manager/page.tsx`, `app/(dashboard)/data-manager/actions.ts`, `components/layout/sidebar.tsx` |
| Guide | new `app/(dashboard)/guide/page.tsx`, `components/layout/sidebar.tsx`, `README.md`, `.ai-sync/ARCHITECTURE.md` |

---

*End of plan. Implementation begins only after the user approves the phase
order and resolves the blocker in Section 12 item 1.*
