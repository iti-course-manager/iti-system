---
description: Create a git commit from current changes
---

# Commit

Create a single git commit for the current work: $ARGUMENTS

## Context to gather first
Run these in parallel:
- `git status`
- `git diff HEAD`
- `git branch --show-current`
- `git log --oneline -10`

## Task
1. Review the changes and draft a clear conventional commit message (`type: description`).
2. Stage only relevant files (avoid secrets like `.env.local`, credentials, dumps). Prefer explicit file paths over `git add -A` when unrelated files exist.
3. Create ONE commit.
4. Show `git status --short` after committing.

## Safety
- Do not push.
- Do not amend unless the user explicitly asked.
- Do not commit secrets or unrelated files.
