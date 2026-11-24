# ACTIVE_STATE.md — it works / it's broken / what's next

> **Protocol:** Read this before starting work. Update it when you finish.
> This file is the live pulse of the repository. If reality and this file
> disagree, fix the file in the same task.
>
> Verified: 2026-10-30, against the uncommitted working tree.

---

## ⚠️ Working-tree status

The repo is in a **large uncommitted working state**. The last commit is
`0bc0bdc feat: classroom overhaul, project sync, write queue and quota hardening`.
Everything listed below as "working" exists only in the working tree and
**must be committed before anyone branches from it** (`agent-` TODO: see
"Next targets").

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
| Uncommitted work | No checkpoint commits exist for the dashboard/feature wave — TDD workflow prescribes staged commits (test → fix → refactor). **A review + commit sweep is the top pending task.** |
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

Candidate next items (ask the user before starting):
1. **Commit sweep** — review + staged commits for the entire working tree
   (Biggest win: turns all current work into recoverable history).
2. **Grades screen weights** — read `RoundSettings` in grades page instead of
   `DEFAULT_SETTINGS` (screen/sheet consistency).
3. Production-build green run (once dev server holds no lock).
4. Coordinator/instructor dashboard parity for scoreboards (see admin
   widgets; instructors get own-slice only — coordinator could get own scope).

Anything else: the user decides; then this list is updated when work starts
and cleared when it lands.
