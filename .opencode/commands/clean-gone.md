---
description: Clean up local git branches whose remote tracking branch is gone
---

# Clean Gone Branches

Clean local branches marked as `[gone]`: $ARGUMENTS

## Steps
1. List branches and worktrees:
   - `git branch -v`
   - `git worktree list`
2. Identify branches marked `[gone]` (including `+` worktree branches). If none, report "No cleanup needed" and stop.
3. For each `[gone]` branch:
   - if it has an associated worktree that is NOT the current worktree, remove it: `git worktree remove --force <worktree>`
   - delete the branch: `git branch -D <branch>`
4. Report which worktrees/branches were removed and show final `git branch -v`.

## Safety
- Never remove the current worktree.
- Show what will be removed before deleting.
