# AGENT_RULES.md — Multi-Agent Handshake Protocol (MANDATORY)

> **MANDATORY WORKFLOW: To conserve tokens and prevent architectural
> hallucinations, you MUST query the local Graphify knowledge graph**
> **(`graphify-out/`) to understand file dependencies and project structure**
> **before writing code. Do not recursively read directories. Always regenerate**
> **the graph after making significant structural changes or adding new files.**
>
> Graphify CLI is expected to be installed on this system. Generate the graph
> with `graphify .` (or the tool's standard initialization command). Output is
> written to `graphify-out/graph.json` (AST) plus `graphify-out/GRAPH_REPORT.md`
> (human-readable summary). Until the graph exists and has been read, do not
> write code that touches module structure.

This repository is worked on by multiple AI agents, often in parallel. To
prevent context loss and architectural drift, these rules are **binding**.
They are written as directives to YOU, the agent about to touch this repo.

---

## 1. THE HANDSHAKE — before ANY task

> **MANDATORY: Before writing any code, you MUST read**
> **`.ai-sync/ACTIVE_STATE.md` and `.ai-sync/ARCHITECTURE.md`**
> **to understand the project.** Also query `graphify-out/` (per the
> mandatory workflow above) to confirm current file dependencies before
> editing anything structural.

Read order (all three, in under a minute):

1. `.ai-sync/ACTIVE_STATE.md` — what currently works, what is bugged, what is planned.
2. `.ai-sync/ARCHITECTURE.md` — the stack, the Sheets schema, routing, business
   logic, theming, and the "hard-won gotchas" section. The gotchas are
   **production incidents**, not style hints. Do not re-learn them the hard way.
3. `.ai-sync/CHANGELOG.md` (top ~20 lines) — what changed most recently, so you
   don't duplicate or undo another agent's fresh work.
4. `graphify-out/GRAPH_REPORT.md` (once generated) — confirmed module graph
   for Classrooms, Interviews, Profile, Data Manager, and theming.

If your task contradicts something in these files, the files win — update your
approach, or (if the files are stale) update the files and say so in your final
report. Never silently code around the documented architecture.

## 2. WHILE WORKING

- **Stay inside the plan.** Do not refactor unrelated systems while the user's
  task is narrow. Fix bugs in the canonical modules listed in
  `ARCHITECTURE.md` §6 — never copy logic into a second implementation.
- **Conventions are law.** TDD (test first), serializable-only props across
  the server/client boundary, cache invalidation after every write, DD/MM/YYYY
  dates, `'` text-marker handling, 0-based `deleteDimension`, round-tab
  titles are foreign keys, write queue for big writes, SSE emit after
  user-visible mutations.
- **PII rules are non-negotiable**: phones render for admins only; emails and
  national IDs are search-only and never rendered; no secrets or PII dumps in
  code or logs.

## 3. THE EXIT PROTOCOL — before concluding your task

> **MANDATORY: Before concluding your task, you MUST update**
> **`.ai-sync/ACTIVE_STATE.md` and `.ai-sync/CHANGELOG.md`**
> **with the exact changes you just made so other agents know what you did.**

- `ACTIVE_STATE.md` — move items between ✅ working / 🐛 bugged / 📌 next
  targets as reality now stands, and keep the "Verified" date line current.
- `CHANGELOG.md` — append your change at the top (newest first), one bullet,
  format: `**Feature (YYYY-MM-DD)** — what + where`. If you touched routes,
  tabs, columns, roles, theme tokens, or business rules, also update the
  matching section of `ARCHITECTURE.md` — do not let it drift.
- **Validation before handoff** (run, don't assume):
  `npm test` green → eslint/tsc clean on touched files → (when the dev server
  does not hold `.next/`) the production build:
  `NODE_OPTIONS='--max-old-space-size=4096' npx next build --webpack`.
- Do not claim a fix without evidence. If a test suite proves it, name the
  test.

## 4. CONCURRENCY courtesy

- Assume another agent may have worked in this repo since your context began —
  that is exactly why the handshake exists.
- If `.ai-sync/ACTIVE_STATE.md` shows a top task in flight that overlaps yours,
  check `git status` / the relevant files before duplicating it.
- Coordination is by handoff, not by description; state must be readable from
  disk. **Working state lives in the working tree and files — not in your
  conversation memory. A session that ends without updating `.ai-sync/`
  has not ended properly.**

---

## 5. Operator workflow (for the human)

Whenever you open a fresh terminal with a new agent, start with the
**Handshake Prompt**:

> "Read AGENT_RULES.md and the .ai-sync folder to sync yourself on the
> project state. Then, [insert your new task here]."

The agent must respond with a one-paragraph summary of ACTIVE_STATE before
coding — that summary is your verification that the handshake happened.
