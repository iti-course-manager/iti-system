# CHANGELOG.md — recent major changes

> Protocol: every agent appends its task's changes here (newest first) with a
> one-line file list. Keep it factual; link the section of
> `.ai-sync/ARCHITECTURE.md` if the change alters architecture.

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
