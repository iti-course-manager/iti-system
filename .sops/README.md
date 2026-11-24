# Standard Operating Procedures (SOPs) — ITI Course Manager

> **A systematic framework for consistent, efficient software development**
>
> Adapted from the Enactus PortSaid SOP framework for our Next.js 16 +
> Google Sheets stack. Provides structured prompts for agentic AI workflows
> and prevents architectural drift across parallel agents.

---

## Purpose

- **Consistency** – Ensure all work follows the same high-quality standards
- **Efficiency** – Reduce decision fatigue and repetitive planning
- **Onboarding** – Help new agents/humans get up to speed quickly
- **AI-Assisted Development** – Provide structured prompts for agentic AI workflows
- **Drift Prevention** – Checkpoint system validates Level 0 → Level 1 → Level 2

---

## Directory Structure

```
{project-root}/
├── .prompts/                         # AI session management
│   ├── AI-GUIDE.md                   # Guide for using SOPs with AI agents
│   └── AI-SESSION.md                 # Session tracker (AI-managed)
├── .sops/                            # Standard Operating Procedures
│   ├── README.md                     # This file (SOP index)
│   ├── templates/                    # Reusable templates and checklists
│   │   ├── project-checklist.md      # Complete project checklist
│   │   └── api-design-template.yaml  # OpenAPI 3.0 specification template
│   ├── phase-0-initialization/       # Project setup and planning (SOP-000 to 006)
│   ├── phase-1-data-layer/           # Google Sheets data layer (SOP-100 to 102)
│   ├── phase-2-api-backend/          # API and backend development (SOP-200 to 206)
│   ├── phase-3-frontend/             # Frontend development (SOP-300 to 306)
│   ├── phase-4-ai-integration/       # AI/LLM integration (when applicable) (SOP-400 to 403)
│   ├── phase-5-quality/              # Testing and quality assurance (SOP-500 to 504)
│   └── phase-6-deployment/           # Deployment and operations (SOP-600 to 603)
└── {project files}
```

---

## SOP Index

### Phase 0: Project Initialization

| SOP | Title | Description |
|-----|-------|-------------|
| [SOP-000](phase-0-initialization/SOP-000-requirements-gathering.md) | Requirements Gathering | Stakeholder interviews, user stories, acceptance criteria |
| [SOP-001](phase-0-initialization/SOP-001-tech-stack-selection.md) | Tech Stack Selection | Decision matrix for languages, frameworks, infrastructure |
| [SOP-002](phase-0-initialization/SOP-002-repository-setup.md) | Repository Setup | Git conventions, branch strategies, commit standards |
| [SOP-003](phase-0-initialization/SOP-003-project-structure.md) | Project Structure | Folder conventions, naming standards |
| [SOP-004](phase-0-initialization/SOP-004-environment-setup.md) | Environment Setup | `.env` templates, secrets management, dev setup |
| [SOP-005](phase-0-initialization/SOP-005-design-patterns.md) | Design Patterns | Architectural & code-level design pattern selection |
| [SOP-006](phase-0-initialization/SOP-006-code-style-standards.md) | Code Style Standards | ESLint, Prettier, formatting, naming conventions |

### Phase 1: Data Layer (Google Sheets)

| SOP | Title | Description |
|-----|-------|-------------|
| [SOP-100](phase-1-data-layer/SOP-100-data-source-selection.md) | Data Source Selection | Google Sheets vs alternatives, scaling considerations |
| [SOP-101](phase-1-data-layer/SOP-101-sheet-schema-design.md) | Sheet Schema Design | Tab/column conventions, header resolution, positional vs named |
| [SOP-102](phase-1-data-layer/SOP-102-seed-data.md) | Seed Data | Test accounts (`@iti.local`), fixture data, anonymization |

### Phase 2: API & Backend

| SOP | Title | Description |
|-----|-------|-------------|
| [SOP-200](phase-2-api-backend/SOP-200-service-layer.md) | Service Layer | Business logic, pure functions in `lib/`, Sheets API wrappers |
| [SOP-201](phase-2-api-backend/SOP-201-repository-pattern.md) | Repository Pattern | Data access layer, cache invalidation, write queue |
| [SOP-202](phase-2-api-backend/SOP-202-api-design.md) | API Design | REST conventions, route handlers, server actions, versioning |
| [SOP-203](phase-2-api-backend/SOP-203-authentication.md) | Authentication | next-auth credentials/JWT, session management |
| [SOP-204](phase-2-api-backend/SOP-204-authorization.md) | Authorization | Role matrix: system_admin > admin > instructor > coordinator |
| [SOP-205](phase-2-api-backend/SOP-205-error-handling.md) | Error Handling | Standard error codes, logging, user-safe messages |
| [SOP-206](phase-2-api-backend/SOP-206-validation.md) | Validation | Zod schemas, Egyptian validators (mobile, national ID) |

### Phase 3: Frontend

| SOP | Title | Description |
|-----|-------|-------------|
| [SOP-300](phase-3-frontend/SOP-300-component-architecture.md) | Component Architecture | Server/client boundary, motion wrappers, composition |
| [SOP-301](phase-3-frontend/SOP-301-styling-standards.md) | Styling Standards | Tailwind v4 `@theme inline`, ITI red/black glassmorphism |
| [SOP-302](phase-3-frontend/SOP-302-ui-ux-design.md) | UI/UX Design | Visual design, dark mode, accessibility, animations |
| [SOP-303](phase-3-frontend/SOP-303-api-integration.md) | API Integration | Data fetching patterns, server actions, SSE live refresh |
| [SOP-304](phase-3-frontend/SOP-304-form-handling.md) | Form Handling | Validation UX, error states, submission flows |
| [SOP-305](phase-3-frontend/SOP-305-page-implementation.md) | Page Implementation | Page composition, layouts, navigation, role-based homes |
| [SOP-306](phase-3-frontend/SOP-306-progressive-web-app.md) | Progressive Web App *(Optional)* | PWA setup, offline support — skipped in MVP |

### Phase 4: AI Integration

| SOP | Title | Description |
|-----|-------|-------------|
| [SOP-400](phase-4-ai-integration/SOP-400-ai-feasibility.md) | AI Feasibility | When to use AI, cost-benefit analysis — skipped in MVP |
| [SOP-401](phase-4-ai-integration/SOP-401-llm-integration.md) | LLM Integration | API patterns, prompt templates — skipped in MVP |
| [SOP-402](phase-4-ai-integration/SOP-402-ai-testing.md) | AI Testing | Evaluation metrics — skipped in MVP |
| [SOP-403](phase-4-ai-integration/SOP-403-cost-monitoring.md) | Cost Monitoring | Token tracking — skipped in MVP |

### Phase 5: Quality Assurance

| SOP | Title | Description |
|-----|-------|-------------|
| [SOP-500](phase-5-quality/SOP-500-unit-testing.md) | Unit Testing | vitest setup, pure function testing, coverage targets |
| [SOP-501](phase-5-quality/SOP-501-integration-testing.md) | Integration Testing | API route tests, sheet client mocking |
| [SOP-502](phase-5-quality/SOP-502-e2e-testing.md) | E2E Testing | Playwright, user flows, accessibility |
| [SOP-503](phase-5-quality/SOP-503-code-review.md) | Code Review | Review checklist, PR templates, feedback guidelines |
| [SOP-504](phase-5-quality/SOP-504-documentation.md) | Documentation | README, `.ai-sync/`, Graphify knowledge graph |

### Phase 6: Deployment & Operations

| SOP | Title | Description |
|-----|-------|-------------|
| [SOP-600](phase-6-deployment/SOP-600-environment-config.md) | Environment Configuration | `.env.example`, secrets, env validation |
| [SOP-601](phase-6-deployment/SOP-601-cicd-pipelines.md) | CI/CD Pipelines | Build with webpack, test on PR, deploy |
| [SOP-602](phase-6-deployment/SOP-602-monitoring.md) | Monitoring & Alerting | SSE status, write-queue health chip |
| [SOP-603](phase-6-deployment/SOP-603-maintenance.md) | Maintenance & Incidents | Runbooks, incident response |

---

## Quick Start

### Starting Work on This Project

1. **Read the multi-agent handshake** (mandatory):
   ```markdown
   Read AGENT_RULES.md and the .ai-sync folder to sync yourself on the
   project state. Then, [insert your new task here].
   ```

2. **Initialize an AI session** (if starting fresh):
   ```markdown
   I'm starting work on ITI Course Manager.
   {Brief description of what you're building or fixing}

   Read .prompts/AI-GUIDE.md to understand the workflow.
   Then initialize .prompts/AI-SESSION.md and begin with the relevant SOP.
   ```

3. **The AI will automatically:**
   - Track progress in `.prompts/AI-SESSION.md`
   - Guide you through each relevant SOP
   - Generate code following the procedures
   - Update session state as you complete phases

### Using with AI Agents

**📖 See [.prompts/AI-GUIDE.md](../.prompts/AI-GUIDE.md) for comprehensive instructions.**

The AI agent manages the workflow:
- **Human provides:** Task description, answers, approvals
- **AI handles:** Session tracking, SOP execution, file creation, progress updates
- **Human reviews:** Outputs, provides feedback, approves completion

---

## SOP Document Structure

Each SOP follows a consistent format:

```markdown
# SOP-XXX: Title

## Purpose
Why this SOP exists and what problem it solves.

## Scope
What this SOP covers and doesn't cover.

## Prerequisites
- [ ] Required SOPs completed
- [ ] Tools/access needed

## Procedure
Step-by-step instructions.

## Review Checklist
- [ ] Verification items

## AI Agent Prompt Template
Structured prompt for AI-assisted execution.

## Outputs
Expected deliverables from this SOP.

## Related SOPs
Links to related procedures.
```

---

## Workflow Overview

```
┌─────────────────────────────────────────────────────────────────────────┐
│                      ITI COURSE MANAGER LIFECYCLE                       │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                         │
│   Phase 0      Phase 1         Phase 2         Phase 3                  │
│   ────────     ────────        ────────        ────────                 │
│   [Init]   ──► [Data Layer] ──► [Backend] ──► [Frontend]                │
│   SOP-000      SOP-100         SOP-200         SOP-300                  │
│   to           to              to              to                      │
│   SOP-006      SOP-102         SOP-206         SOP-306*                 │
│                                                           *skipped MVP   │
│                         │                                             │
│                         ▼                                             │
│                  Phase 4 (Optional)                                   │
│                  ──────────────────                                   │
│                  [AI Integration] ───────── skipped                    │
│                         │                                             │
│                         ▼                                             │
│   Phase 5      Phase 6                                             │
│   ────────     ────────   ──►   🚀 PRODUCTION                          │
│   [Quality]    [Deploy]                                         │
│   SOP-500      SOP-600                                          │
│   to           to                                               │
│   SOP-504      SOP-603                                          │
│                                                                         │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## Templates

| Template | Purpose | Copy To |
|----------|---------|---------|
| [project-checklist.md](templates/project-checklist.md) | Complete project setup checklist | Project root |
| [api-design-template.yaml](templates/api-design-template.yaml) | OpenAPI 3.0 specification | `/docs/api/openapi.yaml` |

---

## Contributing to SOPs

### Adding a New SOP

1. Identify which phase the SOP belongs to
2. Use the next available number in that phase
3. Follow the standard SOP document structure
4. Update this README's SOP Index
5. Add cross-references to related SOPs

### Updating Existing SOPs

1. Document the reason for the change
2. Update the version/date in the SOP
3. Review and update any SOPs that reference the changed SOP
4. Update templates if affected

---

## Version History

| Version | Date | Changes |
|---------|------|---------|
| 1.0.0 | 2026-10-30 | Initial SOP framework adapted for ITI Course Manager (Next.js 16 + Google Sheets) |

---

*"Consistency is the foundation of mastery."*
