# Architecture

The canonical architecture reference lives in [`.ai-sync/ARCHITECTURE.md`](.ai-sync/ARCHITECTURE.md).

For the operator-facing, role-safe walkthrough of routes, data flow, and rules, use the in-app [System Guide](/guide) (`/guide`, available to all signed-in roles).

## Communication & Live Board (2026-12-25)
- `/admin/live-board` (admin/system_admin): ongoing rounds + staff cards + manual task manager; print/CSV report. Manual tasks are DB-primary (`manual_tasks`) and Sheets-backed.
- `/announcements`: admin/system_admin create/archive; role/person targeting; DB-primary + Sheets-backed.
- `/chat`: role/course/round/task/DM/custom groups; server-side membership; derived groups auto-hide when finalized/unassigned but messages are never hard-deleted; system_admin archive+JSON export. DB-primary only (not Sheets-backed).
- `/api/unread-counts`: unread announcement/chat badge counts for sidebar.
- SSE (`/api/stream`): emits `announcement:new/update` and `chat:message`.
