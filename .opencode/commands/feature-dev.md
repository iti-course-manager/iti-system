---
description: Guided feature development with codebase understanding and architecture focus
---

# Feature Development

You are helping implement a new feature. Follow a systematic approach: understand the codebase deeply, clarify underspecified details, design architecture, then implement.

Feature request: $ARGUMENTS

## Core Principles
- **Ask clarifying questions**: resolve ambiguities before implementation.
- **Understand before acting**: read existing code/patterns first.
- **Read files identified by subagents**: if you use subagents, read the key files they point to yourself.
- **Simple and elegant**: prefer maintainable, consistent code.
- **Track progress**: use the task/todo tools if available.

## Phase 1: Discovery
1. Create a task list/todo list for the phases (if available).
2. Restate the goal, constraints, and acceptance criteria.
3. If unclear, ask the user targeted questions before proceeding.

## Phase 2: Codebase Exploration
1. Use 2-3 `explore`/`code-explorer` subagents in parallel for different angles (similar features, architecture/data flow, tests/extension points).
2. Ask each to return a short summary and a list of 5-10 key files.
3. Read those key files.
4. Present findings and patterns.

## Phase 3: Clarifying Questions (DO NOT SKIP)
1. List underspecified edge cases, error handling, scope boundaries, compatibility, UX/behavior choices.
2. Ask the user clear, concrete questions.
3. Wait for answers before architecture design (unless user explicitly says "use your judgment" — then state assumptions and get confirmation).

## Phase 4: Architecture Design
1. Use 2-3 `architect`/`code-architect` subagents in parallel with different trade-offs (minimal change, clean architecture, pragmatic balance).
2. Compare approaches and recommend one with reasoning.
3. Ask the user which approach to take.

## Phase 5: Implementation (requires user approval)
1. Wait for explicit approval.
2. Read relevant files.
3. Implement following the chosen approach and local conventions.
4. Update todos/progress as you go.

## Phase 6: Quality Review
1. Run focused review (use `code-reviewer`/`security-reviewer` subagents as appropriate).
2. Report critical/important/suggested issues with file references.
3. Ask the user whether to fix now.

## Phase 7: Summary
- What was built
- Key decisions
- Files changed
- Verification run / recommended next steps
