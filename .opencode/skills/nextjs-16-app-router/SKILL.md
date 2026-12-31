---
name: nextjs-16-app-router
description: Next.js 16 App Router work in this repo — check local docs before assuming APIs. Use when writing/changing routes, layouts, server/client components, server actions, middleware/proxy, or build config in this Next.js 16 app.
---

# Next.js 16 App Router (this repo)

This repo is Next.js 16 — APIs/conventions may differ from training data. **Read the relevant guide in `node_modules/next/dist/docs/` before writing Next code** (see AGENTS.md), and heed deprecation notices.

## Repo conventions
- App Router under `app/`; feature folders are self-contained: `page.tsx` (server: session gate + data load) + `actions.ts` (`"use server"`) + client `*.tsx`.
- `app/page.tsx` redirects by role; `proxy.ts` gates non-public routes and bounces `/admin/*` for staff.
- Client Components may only receive serializable props — never pass component references. Pattern: server component renders content inside a tiny client motion wrapper (`MotionCard`, `BentoTile` in `components/ui/`).
- Pure helpers needed by clients must live in import-clean modules — never import `lib/users.ts`/`googleSheets.ts` (googleapis/fs/bcrypt) from client code.
- `"use server"` modules may only export async functions; keep constants in client/neutral modules.

## Verify
- `npx tsc --noEmit`, `npm run lint` (touched files), `npm test`
- Build: `NODE_OPTIONS='--max-old-space-size=4096' npx next build --webpack` (Turbopack build panics on this machine; plain builds OOM — only when no dev server holds `.next/`)
