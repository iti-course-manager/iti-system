---
name: nextauth-security
description: next-auth v4 credentials/JWT security in this repo — session shape, revalidation, sessionVersion revocation, and role matrix. Use when changing auth, sessions, roles/permissions, or protected routes/actions.
---

# next-auth Security (this repo)

- next-auth v4 + Credentials/JWT (`lib/auth.ts`); session carries `role`, `assignedRounds`, `name`, `permissions`, `customRoleCode`, `sessionVersion`, `pwFingerprint`.
- **Session invalidation:** `sessionVersion` is persisted on the user and bumped on password reset/change; JWT callback revalidates against DB (via `useSession().update()` trigger + re-read) and rejects stale `sessionVersion`/`pwFingerprint`.
- Roles: `system_admin > admin > instructor > coordinator`. Enforce the server-action role matrix in the action — never trust the UI. Sensitive user management is system_admin-only; `/profile` may only write name/phone/nationalId/avatar/password.
- Effective permissions: `resolveEffectivePermissions()` in `lib/permissions.ts` (base role + custom role; DB role-definition overrides for built-in roles except `system_admin`, wired in `lib/auth.ts`/`lib/users.ts`). Resolve server-side for sensitive actions; never widen from a stale session snapshot.
- Rate limiting: async Redis limiter (`checkRateLimitAsync`) with PG/Loki persisted fallback in `lib/rateLimit.ts`.
- Test accounts (`@iti.local`) skip profile requirements (`isTestAccount` in `lib/userProfile.ts`); not permanent — system_admin can delete/create them.

## Verify
- `npx tsc --noEmit`, `npm test`; manually check stale-session rejection after a password/role change.
