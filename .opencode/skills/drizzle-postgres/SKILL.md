---
name: drizzle-postgres
description: Drizzle/Postgres patterns for this repo — schema, migrations, and the collection_documents bridge. Use when changing DB schema, migrations, document stores, or DATA_BACKEND=postgres paths.
---

# Drizzle / Postgres (this repo)

- Stack: Drizzle ORM + `postgres` driver; schema in `lib/server/db/schema.ts`, client in `lib/server/db/client.ts`, config in `drizzle.config.ts`, migrations in `drizzle/` (0000–0002).
- Scripts: `npm run db:generate`, `npm run db:migrate`, `npm run db:studio`.
- Engine is env-gated: `DATA_BACKEND=lokijs` (default, embedded LokiJS in `lib/db.ts`) vs `postgres`. Postgres paths activate only when configured — check `pgDocumentsEnabled()` (`lib/server/db/documentStore.ts`) before assuming a store is PG-backed.
- Generic document stores bridge through `collection_documents` via `upsertDocument/getDocument/listDocuments/deleteDocument` in `lib/server/db/documentStore.ts`.
- **Every writer must call the matching cache invalidator** (module TTL caches + React `cache()` everywhere) or the UI shows stale data.
- Single-instance constraints remain for LokiJS/SSE/in-memory state — do not scale past one Node process without rework (see AGENTS.md).
- Verify: `npx tsc --noEmit`, `npm test`; for PG changes, apply migrations and smoke-test the affected store.
