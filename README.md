# ITI Course Manager

Next.js 16 course-management dashboard. **DB-primary** with **Google Sheets backup/sync** via service account (`googleapis`). The live data backend is env-gated by `DATA_BACKEND`: `lokijs` (default — embedded LokiJS at `data/iti.db.json`, gitignored) or `postgres` (Drizzle/Postgres, with Redis for shared rate limits/locks/pubsub and S3-compatible uploads; see `.env.example` and `docker-compose.dev.yml` for a local Postgres + Redis + S3-mock stack). Login via next-auth credentials with four roles: `system_admin` > `admin` > `instructor` > `coordinator`.

## Quick start

Requirements: Node.js 20+, a Google Cloud service account.

```bash
npm install
cp .env.example .env.local   # then fill in the values below
npm run dev                  # http://localhost:3000
```

1. Create a Google Cloud service account, download its key, and **share the
   spreadsheet with the service-account email** (Editor access).
2. Fill `.env.local` (all variable names are exact — see `.env.example`):

| Variable | Purpose |
|---|---|
| `NEXTAUTH_URL` | App URL (`http://localhost:3000` locally) |
| `NEXTAUTH_SECRET` | Long random string for session signing |
| `MAIN_SPREADSHEET_ID` | Main spreadsheet ID (`Form_Responses_1`, round tabs) |
| `SETTINGS_SPREADSHEET_ID` | Settings spreadsheet ID (`SystemUsers`, assignments, finalized rounds, logs, etc.) |
| `GOOGLE_CLIENT_EMAIL` | Service-account email |
| `GOOGLE_PRIVATE_KEY` | Private key, keep `\n` escaped |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | Seed admin (created on first run) |
| `COURSE_ROSTER_SHEET_ID` | Optional second spreadsheet for roster stats |
| `DATA_BACKEND` | `lokijs` (default) or `postgres` (multi-instance cutover) |
| `DATABASE_URL` / `REDIS_URL` | Postgres / Redis URLs (required when `DATA_BACKEND=postgres`) |
| `S3_BUCKET` / `S3_ENDPOINT` / `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` | S3-compatible uploads (optional; local disk otherwise) |

## Test accounts

The 4 defaults below are auto-seeded only on first bootstrap (empty user store),
with default password `1234` (or `TEST_ACCOUNTS_DEFAULT_PASSWORD`).
**System admin must change these passwords after first login/setup.** They are
not permanent — a system admin can delete them and create more test accounts
(any `@iti.local` account is treated as a test account / profile-exempt).

| Email | Role | Default password |
|---|---|---|
| `admin@iti.local` | admin | `1234` (or `TEST_ACCOUNTS_DEFAULT_PASSWORD`) |
| `system@iti.local` | system_admin | `1234` (or `TEST_ACCOUNTS_DEFAULT_PASSWORD`) |
| `instructor@iti.local` | instructor | `1234` (or `TEST_ACCOUNTS_DEFAULT_PASSWORD`) |
| `coordinator@iti.local` | coordinator | `1234` (or `TEST_ACCOUNTS_DEFAULT_PASSWORD`) |

Existing accounts are never overwritten.

## How it works

**Pipeline:** Interviews → Allocate → Classroom → Final Grades. For the full
role/data-flow reference, see the in-app **[System Guide](/guide)** (available
to all signed-in roles) and `ARCHITECTURE.md`.

- **Interviews** (admins; assigned instructors get a locked view) — triage
  applicants from the registration sheet (`Pass` / `Waitlist` / `Reject`),
  then allocate passed students into a round tab. Interview-Pass only grants
  course entry; it never passes the course itself.
- **Classrooms** — per-round attendance (`Day N`) and grades (`Task N`,
  Project, Quiz /30, Bonus). Live-saved to the sheet with real-time sync.
- **Final Grades** — read-only totals with a **Finalize** workflow: set per-round
  weights in the modal → Totals written + sheet sorted → round locks and leaves
  Classrooms. **Unfinalize** unlocks it again.
- **Data Manager** — raw spreadsheet editor (all tabs, all cells).
- **Live Board** (admins) — ongoing course/round cards, staff cards (tasks/assignments), manual task manager, print/CSV report.
- **Announcements** — admin/system_admin post targeted announcements (everyone/roles/people); all roles read/mark read.
- **Chat** — role/course/round/task/DM/custom group chats with server-side membership, SSE updates, system_admin archive+JSON export (DB-kept, not hard-deleted).
- **Profile** (`/profile`, all roles) — edit name/phone/ID/photo, change
  password, view assigned rounds.

**Roles at a glance:** `system_admin` manages users and everything else;
`admin` runs operations but not user management; `instructors` work only
their assigned rounds/interview scopes; `coordinators` view dashboards and
assigned rounds.

## Scoring & status rules

```
Total = (Bonus × bonusMult) + (Attendance × attWeight) + Project + Exam + Σ(Tasks)
```

- **Disqualified:** ≥ 2 absences **or** ≥ 3 missed tasks (empty or `0`).
  Project/Quiz/Bonus never count as tasks; `Excused` is not an absence.
- **Pass:** ≤ 1 absence, ≤ 2 missed tasks, quiz > 10/30.
- Default weights: 10 pts/present day, bonus ×2, everything else ×1
  (customizable per round at Finalize time).

## Spreadsheet tabs

| Tab | Purpose |
|---|---|
| `Form_Responses_1` | Applicant master (auto-adds `Interview`, `Round`, `Final Status`) |
| `SystemUsers` | Accounts: `Email, PasswordHash, Role, AssignedRounds, ResetToken, TokenExpiry, Name, Phone, NationalId, Avatar` |
| `InterviewAssignments` | Instructor interview scopes (auto-created) |
| `FinalizedRounds` | Finalize records + grading weights (auto-created) |
| `<round>` tabs | One per classroom round (`Day N` / `Task N` / grades / `Total`) |

Never rename a live round tab — tab titles are referenced by assignments,
the Round column, and interview scopes.

## Development

```bash
npm run dev      # local server (:3000), `npm run tunnel` to expose it
npm run lint     # eslint
npm test         # vitest (unit suites under lib/)
npm run build    # use `npx next build --webpack` — Turbopack panics here;
                 # prefix NODE_OPTIONS='--max-old-space-size=4096' (OOM guard)
```

Uploaded profile photos live in `./uploads/` (gitignored) — back it up with
deployments. Chat history is DB-only (not backed up to Sheets); other core data is backed up via DB Sync / migrate. Never commit `.env.local`, service-account keys, or real
personal data; see `AGENTS.md` for contributor/agent conventions.
