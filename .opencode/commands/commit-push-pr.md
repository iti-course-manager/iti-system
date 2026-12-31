---
description: Commit changes, push branch, and open a PR
---

# Commit, Push, PR

Commit current changes, push, and open a pull request: $ARGUMENTS

## Context to gather first
Run these in parallel:
- `git status`
- `git diff HEAD`
- `git branch --show-current`
- `git remote -v`
- `git log --oneline -10`

## Task
1. If on `main`/`master`, create a new branch with a clear name (unless the user specified one).
2. Stage only relevant files (never secrets like `.env.local`, credentials, dumps). Prefer explicit paths.
3. Create ONE commit with a clear conventional message.
4. Push with `git push -u origin <branch>`.
5. Create a PR with `gh pr create` (use a clear title/body; include test/verification notes). If `gh` is unavailable or unauthenticated, report the blocker and give the exact command.

## Safety
- Do not force-push.
- Do not amend unless explicitly asked.
- Do not include unrelated files.
