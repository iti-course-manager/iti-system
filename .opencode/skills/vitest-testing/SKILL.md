---
name: vitest-testing
description: Vitest testing in this repo — unit/integration tests under lib/ and app/, no Playwright installed. Use when writing, fixing, or running tests, or adding coverage.
---

# Vitest Testing (this repo)

- Runner: Vitest (`npm test` = `vitest run`, ~87 files / 732 tests under `lib/` and `app/`). No Jest, no Playwright dependency installed — `e2e-testing` (Playwright patterns) is aspirational; don't add Playwright tests without installing/configuring it first.
- Follow TDD: write failing test → run focused file (`npx vitest run lib/<file>.test.ts`) making sure it's RED for the right reason → minimal fix → GREEN → refactor.
- Test behavior, not implementation details. Keep tests isolated (own fixtures/mocks, no order dependence).
- DB/Sheets-dependent code: prefer the existing pure-helper modules (e.g. `lib/grading.ts`, `lib/classroomStatus.ts`, `lib/interviewFilter.ts`, `lib/validators.ts`) — business rules have single implementations; fix bugs there and test there.
- Server-only modules can't be imported from client tests the same way — check import-clean boundaries (`lib/userProfile.ts`, `lib/finalized.ts` are client-safe).
- Verification bar: `npm test` green, then eslint/tsc on touched files.
