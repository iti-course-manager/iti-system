<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Protected zone: interviews tab

The interview pipeline (`app/(dashboard)/interviews/` + its libs) has broken
repeatedly from well-meaning edits. Treat these files as frozen: do not
restructure, rename, or "simplify" them without an explicit user request.

Protected files:
- `app/(dashboard)/interviews/page.tsx`
- `app/(dashboard)/interviews/round-allocator.tsx`
- `app/(dashboard)/interviews/actions.ts`
- `app/(dashboard)/interviews/assignment-manager.tsx`
- `lib/interviewFilter.ts`
- `lib/interviewAssignments.ts`
- `lib/dates.ts`
- `lib/validators.ts`
- `lib/ambassadorEmails.ts`
- Sidebar interviews links (`components/layout/sidebar.tsx`)

Invariants — never change these silently (any change needs explicit approval):
1. Sheet status contract: exactly `"Pass" | "Waitlist" | "Reject"`.
2. The `Interview` column auto-creates if missing (`resolveInterviewColumn`).
3. Row mapping: sheet row = `index + 2`; row keys stay `` `${student.id}-${index}` ``.
4. `InterviewTableRow` keeps its props→state status sync effect. Server-driven
   changes (bulk, sync) arrive as new props after `router.refresh()` — without
   the effect the table silently shows stale statuses.
5. Bulk allocate and bulk status actions apply to the FULL filtered set, never
   just the visible 50 rows.
6. `updateInterviewStatusAction` role matrix: admins pass through, instructors
   are scope-checked against their own assignments via a server-side row read,
   coordinators are denied.
7. `allocateToRoundAction` is admin-only; bulk status is system_admin-only with
   a 500-row cap.
8. Locked (instructor) mode: filters come from the assignment and stay
   disabled, sessionStorage filter restore is skipped, sync/allocate/bulk UI
   stays hidden, search box stays enabled.
9. Contact privacy: phone column renders for admins only; email and national ID
   are search-only for everyone and never rendered.
10. `lib/interviewFilter.ts` is the single filter implementation — the UI and
    the server scope check must never drift apart. Fix bugs there, not in copies.

Mandatory checklist before finishing ANY edit touching these files:
- [ ] `npx tsc --noEmit` passes
- [ ] `npx eslint` on touched files passes
- [ ] `npm test` passes (see `vitest.config.ts`)
- [ ] Manual matrix: admin full flow, instructor locked view + filter-tamper
      attempt rejected server-side, bulk confirm + cap, coordinator redirect
- [ ] `npm run build` passes
