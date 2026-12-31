---
description: Comprehensive PR review using specialized subagents
---

# Comprehensive PR Review

Run a comprehensive pull request review using specialized subagents.

Review aspects (optional): $ARGUMENTS

## Workflow

1. **Determine scope**
   - Run `git status`, `git diff --name-only`, and `git diff --stat`.
   - If reviewing a PR, also run `gh pr view --json number,title,body,url,headRefName,baseRefName` and `gh pr diff` (if `gh` is available).
   - If the user specified aspects, honor them; default is `all`.

2. **Choose applicable reviews**
   - **Always**: `code-reviewer` (quality/bugs/AGENTS.md or CLAUDE.md compliance where relevant)
   - **If tests changed**: `pr-test-analyzer`
   - **If comments/docs changed**: `comment-analyzer`
   - **If error handling changed**: `silent-failure-hunter`
   - **If types/API contracts changed**: `type-design-analyzer`
   - **After findings/polish pass**: `code-simplifier` (suggestions only, no unsolicited refactor)

3. **Launch subagents**
   - Prefer parallel subagents when independent.
   - Give each subagent: PR title/description (if any), changed file list, and the exact aspect to review.
   - Ask for file:line evidence and confidence.

4. **Aggregate results**
   Return:
   - **Critical issues** (must fix)
   - **Important issues** (should fix)
   - **Suggestions** (nice to have)
   - **Strengths**
   - **Recommended action plan**

## False-positive guard
Do not flag:
- pre-existing issues outside the change
- issues a linter/typecheck/compiler would obviously catch unless you confirmed they fail
- speculative issues with no concrete evidence
- pure style nitpicks unless they violate project conventions

## Notes
- Use `gh` CLI for PR metadata/diff when available; do not use web fetch for GitHub PR data.
- For code links in PR comments, use full commit SHA and `Lstart-Lend` format.
