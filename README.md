# ITI Course Manager

Next.js App Router dashboard for ITI course management. Google Sheets is the database. NextAuth credentials gate Admin vs Coordinator access.

## Local login

```
npm run dev
```

- Admin: `admin@iti.local` / `admin123`
- Coordinator: `coordinator@iti.local` / `coord123`

## Google Sheets

1. Create a Google Cloud service account and share the spreadsheet with that email.
2. Copy `.env.example` to `.env.local` and fill:

- `GOOGLE_SHEETS_SPREADSHEET_ID`
- `GOOGLE_SERVICE_ACCOUNT_EMAIL`
- `GOOGLE_PRIVATE_KEY` (keep `\n` escaped)

Expected tabs:

- `Registration` (read-only student intake)
- `Project Grades` (read-only, matched by Name/Phone)
- `Settings` (admin variables)
- One generated tab per course/round (read/write)

## Scoring

`Total Score = (Bonus × 2) + (Attendance Days × 10) + Project + Exam + Σ(Tasks)`

Disqualified when absences ≥ 2 or missed tasks ≥ 2. Coordinators may set attendance for today only.
