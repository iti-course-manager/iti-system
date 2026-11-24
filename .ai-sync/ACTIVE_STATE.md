# ACTIVE_STATE.md — it works / it's broken / what's next

> **Protocol:** Read this before starting work. Update it when you finish.
> This file is the live pulse of the repository. If reality and this file
> disagree, fix the file in the same task.
>
> Verified: 2026-11-24, against `origin/main`.

---

## ⚠️ Working-tree status

All work is committed and pushed to `origin/main`. The old large uncommitted
sweep was resolved on 2026-11-24 (`b3cdd17` + doc follow-up `16fac78`); the
working tree is clean. See `.ai-sync/CHANGELOG.md` for the history.

## ✅ Fully working (verified by tests / build passes)

### Auth, roles, routing
- Credentials login (bcrypt), JWT sessions, password reset via SMTP + reset tokens.
- Role homes + route gating via `proxy.ts` + server-side re-checks.
- Test accounts (`@iti.local`) bypass profile requirements.

**Tests:** 24 vitest suites, 247 tests green at last run (2026-10-30).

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

Candidate next items (ask the user before starting):
1. **Grades screen weights** — read `RoundSettings` in grades page instead of
   `DEFAULT_SETTINGS` (screen/sheet consistency).
2. Production-build green run (once dev server holds no lock).
3. Coordinator/instructor dashboard parity for scoreboards (see admin
   widgets; instructors get own-slice only — coordinator could get own scope).

Anything else: the user decides; then this list is updated when work starts
and cleared when it lands.
