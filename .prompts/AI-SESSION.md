# AI Development Session — ITI Course Manager

> **AI Agent Responsibility:** This file is managed by the AI agent. The human only provides the initial project description—the AI fills in and updates everything else.

---

## 🤖 AI Agent Instructions

**On first session:**

1. Fill in the Project Overview table (name, description, root, date)
2. Document the Project Goals from the user's description
3. Begin with SOP-000 and update the tracker as you progress

**On each SOP completion:**

1. Update the SOP's status in the Progress Tracker (⬚ → ✅)
2. Record the actual output locations
3. Add any notes about deviations or decisions
4. Update the "Current Session" section for the next SOP
5. Update the "Session Prompt Template" with current state
6. Add an entry to the Session Log

**On phase completion:**

1. Update the Checkpoint Tracker with document locations and key decisions
2. Run the checkpoint prompt from `AI-GUIDE.md` → "Checkpoint System"
3. Record checkpoint status and any issues found
4. Await human approval before proceeding to the next phase

**On session resume:**

1. Read this file to recover context
2. Continue from the next incomplete SOP
3. Update all sections as you progress

---

## 📋 Project Overview

| Field            | Value                                          |
| ---------------- | ---------------------------------------------- |
| **Project Name** | ITI Course Manager                             |
| **Description**  | Next.js 16 App Router staff platform for ITI short-course program management (applicant intake, interview triage, classroom attendance/grading, finalization, grade publication) backed by Google Sheets via service account |
| **Project Root** | `{/absolute/path/to/iti-system}`               |
| **Started**      | {YYYY-MM-DD}                                   |

---

## Project Goals

<!-- Briefly describe the core functionality (2-5 bullet points) -->

- Staff dashboards (admin, instructor, coordinator) with live-computed, role-scoped data
- Applicant intake + interview triage (Pending triage / In interview / Settled) with round allocation
- Classroom attendance + grading grid with per-round settings and disqualification rules
- Finalize rounds with weighted totals, store weights, render read-only grades
- Data Manager raw sheet editor + advanced tools (filters, presets, reports, PDF export)
- SSE live-refresh, global search, activity feed, write queue for Sheets quota safety

---

## SOP Progress Tracker

### Phase 0: Initialization

| SOP | Title                  | Status | Output Location                         | Notes |
| --- | ---------------------- | ------ | --------------------------------------- | ----- |
| 000 | Requirements Gathering | ⬚      | `/docs/requirements.md`                 |       |
| 001 | Tech Stack Selection   | ⬚      | `/docs/tech-stack.md`                   |       |
| 002 | Repository Setup       | ⬚      | `README.md`, `.gitignore`, `CONTRIBUTING.md` |       |
| 003 | Project Structure      | ⬚      | Folder structure                        |       |
| 004 | Environment Setup      | ⬚      | `.env.example`, `/docs/setup.md`        |       |
| 005 | Design Patterns        | ⬚      | `/docs/architecture/design-patterns.md` |       |
| 006 | Code Style Standards   | ⬚      | Linter/formatter configs                |       |

### Phase 1: Data Layer (Google Sheets)

| SOP | Title                      | Status | Output Location                  | Notes |
| --- | -------------------------- | ------ | -------------------------------- | ----- |
| 100 | Data Source Selection      | ⬚      | `/docs/tech-stack.md`            | Google Sheets via service account |
| 101 | Sheet Schema Design        | ⬚      | `/docs/database/sheet-schema.md` | Main file tabs + settings file tabs |
| 102 | Seed / Test Data           | ⬚      | `/seeds/` or test fixtures       | Test accounts `@iti.local` |

### Phase 2: API & Backend

| SOP | Title              | Status | Output Location                                      | Notes |
| --- | ------------------ | ------ | ---------------------------------------------------- | ----- |
| 200 | Service Layer      | ⬚      | `lib/googleSheets.ts`, `lib/dashboardStats.ts`       |       |
| 201 | Repository Pattern | ⬚      | Thin server-only modules around Sheets API           |       |
| 202 | API Design         | ⬚      | `app/api/**/route.ts` + server actions               |       |
| 203 | Authentication     | ⬚      | next-auth credentials/JWT, `lib/auth.ts`             |       |
| 204 | Authorization      | ⬚      | Role matrix: system_admin > admin > instructor > coordinator |       |
| 205 | Error Handling     | ⬚      | Generic user messages, server-side logging           |       |
| 206 | Validation         | ⬚      | Zod schemas, Egyptian validators (`lib/validators.ts`) |       |

### Phase 3: Frontend

| SOP | Title                  | Status | Output Location                | Notes |
| --- | ---------------------- | ------ | ------------------------------ | ----- |
| 300 | Component Architecture | ⬚      | `components/` structure        |       |
| 301 | Styling Standards      | ⬚      | `app/globals.css`, Tailwind v4 |       |
| 302 | UI/UX Design           | ⬚      | `/docs/frontend/visual-design.md` | Dark red/black glassmorphism |
| 303 | API Integration        | ⬚      | Server components + actions   |       |
| 304 | Form Handling          | ⬚      | React Hook Form + Zod         |       |
| 305 | Page Implementation    | ⬚      | `app/(dashboard)/**/page.tsx` |       |
| 306 | Progressive Web App    | ⏭️      | *(Optional — not in MVP)*     | Skipped |

### Phase 4: AI Integration

| SOP | Title           | Status | Output Location           | Notes |
| --- | --------------- | ------ | ------------------------- | ----- |
| 400 | AI Feasibility  | ⏭️      | *(Not in MVP)*            | Skipped |
| 401 | LLM Integration | ⏭️      | *(Not in MVP)*            | Skipped |
| 402 | AI Testing      | ⏭️      | *(Not in MVP)*            | Skipped |
| 403 | Cost Monitoring | ⏭️      | *(Not in MVP)*            | Skipped |

### Phase 5: Quality

| SOP | Title               | Status | Output Location                    | Notes |
| --- | ------------------- | ------ | ---------------------------------- | ----- |
| 500 | Unit Testing        | ✅      | `lib/*.test.ts`, vitest           | 24 suites green |
| 501 | Integration Testing | ⬚      | API route tests                   |       |
| 502 | E2E Testing         | ⬚      | Playwright                        |       |
| 503 | Code Review         | ⬚      | PR template, review checklist     |       |
| 504 | Documentation       | ✅      | `.ai-sync/`, README, AGENTS.md    | Graphify knowledge graph |

### Phase 6: Deployment

| SOP | Title                     | Status | Output Location                        | Notes |
| --- | ------------------------- | ------ | -------------------------------------- | ----- |
| 600 | Environment Configuration | ⬚      | `.env.example`, `/docs/deployment.md` |       |
| 601 | CI/CD Pipelines           | ⬚      | `.github/workflows/`                  |       |
| 602 | Monitoring & Alerting     | ⬚      | SSE status, write-queue chip          |       |
| 603 | Maintenance & Incidents   | ⬚      | Runbooks, `/docs/incident-response.md` |       |

**Status Legend:**

- ⬚ Not Started
- 🔄 In Progress
- ✅ Complete
- ⏭️ Skipped (not applicable)

---

## �️ Checkpoint Tracker

> **AI Agent Responsibility:** Update this section as you complete each phase. Fill in the document locations and key decisions so checkpoints can be run efficiently.
>
> **See:** `AI-GUIDE.md` → "Checkpoint System" for the checkpoint prompt template.

### Source of Truth (Level 0)

These are human-approved and must never be contradicted:

| Document        | Location                   | Last Updated | Key Decisions                                            |
| --------------- | -------------------------- | ------------ | -------------------------------------------------------- |
| Requirements    | `/docs/requirements.md`    | {date or ⬚}  | {e.g., "Staff-only app, Google Sheets backend"}          |
| Tech Stack      | `/docs/tech-stack.md`      | {date or ⬚}  | {e.g., "Next.js 16, googleapis, vitest, tailwind v4"}   |
| Architecture    | `.ai-sync/ARCHITECTURE.md` | {date}       | {e.g., "getchas list, gotcha-driven validation"}         |
| Execution Brief | `/docs/execution-brief.md` | {date or ⬚}  | {e.g., "5 entities, tech adaptations, SOPs skipped"}     |

### Phase 1 Checkpoint — Data Layer (Google Sheets)

| Design Doc (Level 1) | Location                    | Traces to Requirement                           |
| -------------------- | --------------------------- | ----------------------------------------------- |
| Data Source Selection| `/docs/tech-stack.md`       | {e.g., "Google Sheets for relational-free data"} |
| Sheet Schema         | `/docs/database/sheet-schema.md` | {e.g., "All tabs + columns mapped"}       |
| Seed / Test Data     | {location or ⬚}             | {e.g., "Test data for all user roles"}          |

| Implementation (Level 2) | Location                            | Traces to Design      |
| ------------------------ | ----------------------------------- | --------------------- |
| Sheets client            | `lib/googleSheets.ts`               | {e.g., "Matches schema"} |
| Cache invalidation       | `lib/googleSheets.ts` + invalidators|                       |
| Write queue              | `lib/sheetsWriteQueue.ts`           |                       |

**Checkpoint Status:** ⬚ Not Run / ✅ Passed / ⚠️ Issues Found  
**Last Run:** {date}  
**Issues:** {none or list issues}

---

### Phase 2 Checkpoint — Backend/API

| Design Doc (Level 1) | Location                    | Traces to Requirement            |
| -------------------- | --------------------------- | -------------------------------- |
| API Endpoints        | `docs/api/endpoints.md`     | {e.g., "CRUD for all resources"} |
| Auth Strategy        | `lib/auth.ts`               | {e.g., "JWT per tech-stack.md"}  |
| Error Codes          | {location or ⬚}             |                                  |
| Role Matrix          | `ARCHITECTURE.md` §5        |                                    |

| Implementation (Level 2) | Location                    | Traces to Design |
| ------------------------ | --------------------------- | ---------------- |
| API Routes               | `app/api/**/route.ts`       |                  |
| Server Actions           | `app/(dashboard)/**/actions.ts` |                |
| Auth Module              | `lib/auth.ts`               |                  |
| Validation Schemas       | `lib/validators.ts`         |                  |

**Checkpoint Status:** ⬚ Not Run / ✅ Passed / ⚠️ Issues Found  
**Last Run:** {date}  
**Issues:** {none or list issues}

---

### Phase 3 Checkpoint — Frontend

| Design Doc (Level 1)   | Location                    | Traces to Requirement              |
| ---------------------- | --------------------------- | ---------------------------------- |
| Component Architecture | `docs/frontend/components.md` | {e.g., "Component per user story"} |
| Styling Standards      | `app/globals.css`           |                                    |
| Form Patterns          | `Zod + react-hook-form`     |                                    |

| Implementation (Level 2) | Location                       | Traces to Design |
| ------------------------ | ------------------------------ | ---------------- |
| Components               | `components/`                  |                  |
| Pages/Routes             | `app/(dashboard)/**/page.tsx`  |                  |
| Server Actions           | `app/(dashboard)/**/actions.ts`|                  |

**Checkpoint Status:** ⬚ Not Run / ✅ Passed / ⚠️ Issues Found  
**Last Run:** {date}  
**Issues:** {none or list issues}

---

### Phase 5 Checkpoint — Pre-Deployment Quality

| Validation                     | Status | Notes                |
| ------------------------------ | ------ | -------------------- |
| All user stories implemented   | ⬚      |                      |
| Test coverage meets target     | ⬚      | {e.g., "80% target"} |
| No critical security issues    | ⬚      |                      |
| Tech stack compliance verified | ⬚      |                      |
| Documentation complete         | ✅      | `.ai-sync/` docs live |
| Graphify graph generated       | ✅      | `graphify-out/graph.json` |

**Checkpoint Status:** ⬚ Not Run / ✅ Passed / ⚠️ Issues Found  
**Last Run:** {date}  
**Issues:** {none or list issues}

---

## 📦 Context Cache

> **AI Agent:** After completing each SOP, cache key outputs here so future SOPs
> don't need to re-read full prerequisite files. Update inline as you progress.

### Cached Decisions

| Decision        | Value                                        | Source                                  | Set By  |
| --------------- | -------------------------------------------- | --------------------------------------- | ------- |
| Framework       | Next.js 16 App Router                        | `/docs/tech-stack.md`                   | SOP-001 |
| Database        | Google Sheets (service account)              | `/docs/tech-stack.md`                   | SOP-001 |
| Auth            | next-auth credentials/JWT                    | `lib/auth.ts`                           | SOP-203 |
| Styling         | Tailwind v4 + framer-motion                  | `app/globals.css`                       | SOP-301 |
| Testing         | vitest                                       | `package.json`                          | SOP-500 |
| Build           | `NODE_OPTIONS='--max-old-space-size=4096' npx next build --webpack` | `AGENTS.md` | SOP-600 |
| Branching       | GitHub Flow                                  | `CONTRIBUTING.md`                       | SOP-002 |
| Commit Format   | Conventional Commits                         | `CONTRIBUTING.md`                       | SOP-002 |
| Roles           | system_admin > admin > instructor > coordinator | `ARCHITECTURE.md` §5             | SOP-204 |
| Graphify        | CLI v0.9.97, `--code-only` mode              | `graphify-out/graph.json`               | SOP-504 |

### Cached File Locations

| Artifact        | Path                                      | Last Updated By |
| --------------- | ----------------------------------------- | --------------- |
| Requirements    | `/docs/requirements.md`                   | SOP-000         |
| Tech Stack      | `/docs/tech-stack.md`                     | SOP-001         |
| Execution Brief | `/docs/execution-brief.md`                | Phase 0         |
| Sheet Schema    | `/docs/database/sheet-schema.md`          | SOP-101         |
| API Spec        | `docs/api/endpoints.md`                   | SOP-202         |
| Component Docs  | `docs/frontend/components.md`             | SOP-300         |
| Visual Design   | `docs/frontend/visual-design.md`          | SOP-302         |
| Page Manifest   | `docs/frontend/page-manifest.md`          | SOP-305         |
| Graphify Graph  | `graphify-out/graph.json`                 | SOP-504         |
| Architecture    | `.ai-sync/ARCHITECTURE.md`                | Agent           |
| Active State    | `.ai-sync/ACTIVE_STATE.md`                | Agent           |
| Changelog       | `.ai-sync/CHANGELOG.md`                   | Agent           |

---

## 🔄 Current Session

### Active SOP

**SOP:** {Current SOP number, e.g., SOP-000}  
**Title:** {Current SOP title}  
**Status:** 🔄 In Progress

### Context Files to Read

```
.sops/phase-0-initialization/SOP-000-requirements-gathering.md    # The procedure
# No prerequisites for SOP-000 (it's the first SOP)
```

### Expected Outputs

- [ ] `/docs/requirements.md`

### Iterative SOP Progress

> **AI Agent:** If the current SOP is iterative (SOP-200, 201, 202, or 305), track per-unit progress here. Copy this template for each iterative SOP you execute.

<!--
### Iterative SOP: SOP-{XXX} — {Title}

**Manifest Approved:** ⬚ / ✅

| # | Work Unit | Status | Output Files | Checkpoint |
|---|-----------|--------|--------------|------------|
| 1 | {Unit A}  | ⬚     | {files}      | ⬚         |
| 2 | {Unit B}  | ⬚     | {files}      | ⬚         |
| 3 | {Unit C}  | ⬚     | {files}      | ⬚         |

**Coverage:** 0/{total} units complete
**Status Legend:** ⬚ Not Started · 🔄 In Progress · ✅ Complete
-->

---

## 📝 Session Prompt Template

> **AI Agent:** When updating this section, select the correct **Prompt Pattern** from `AI-GUIDE.md` → "Prompt Patterns" based on the current situation:
>
> | Situation                                       | Pattern to Use                               |
> | ----------------------------------------------- | -------------------------------------------- |
> | Executing a single non-iterative SOP            | **Pattern 1:** Execute a Single SOP          |
> | Resuming from a previous session                | **Pattern 2:** Continue From Last Session    |
> | Executing multiple related SOPs in sequence     | **Pattern 3:** Execute Multiple Related SOPs |
> | Reviewing/verifying completed SOP outputs       | **Pattern 4:** Review and Verify             |
> | Starting a brand new session (context recovery) | **Pattern 5:** Recover Context               |
> | Executing an iterative SOP (200, 201, 202, 305) | **Pattern 6:** Execute Iterative SOP         |
>
> Copy the matching pattern template from `AI-GUIDE.md`, fill in the project-specific values, and replace the prompt below.

```markdown
{Paste the selected Prompt Pattern here, filled in with project-specific values.}

{Example — if next SOP is SOP-101 (non-iterative), use Pattern 1:}

Execute SOP-101 (Sheet Schema Design).

Read:

- `.prompts/AI-SESSION.md` for context
- `/docs/requirements.md` for data entities
- `/docs/tech-stack.md` for data source choice

Follow the SOP's Procedure section step by step.
Create all outputs listed in the SOP's Outputs section.
Update `.prompts/AI-SESSION.md` when complete.
```

---

## 📓 Session Log

### Session 1 — {YYYY-MM-DD}

**SOPs Completed:** {e.g., SOP-000, SOP-001}  
**Files Created:**

- {List files created}
  **Notes:** {Any observations, decisions, or deviations}
