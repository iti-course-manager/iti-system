# Backup & Restore Runbook (ITI Course Manager)

## What gets backed up
- **DB JSON snapshot** (primary data): `data/backups/iti-db-backup-<timestamp>.json` (latest 14 kept by cron).
- **Uploads zip** (avatars/course files): `data/backups/iti-uploads-backup-<timestamp>.zip` (latest 14 kept by cron).
- **Optional off-host webhook**: POSTs JSON backup when `DB_BACKUP_WEBHOOK_URL` is set.

## Security notes
- Local DB backups are **full restore backups** and may contain sensitive auth material (password hashes/reset tokens). Store/protect accordingly.
- Off-host webhook payload **redacts** user password/reset fields by default. Set `DB_BACKUP_WEBHOOK_INCLUDE_SECRETS=true` only for a trusted restore target.
- Optional at-rest/in-transit protection: set `DB_BACKUP_ENCRYPTION_KEY` to encrypt backup payloads (AES-256-GCM envelope). Restore/drill require the same key.

## Restore (DB)
1. Stop the app.
2. Copy the chosen backup JSON to a safe location.
3. (Optional drill first) Validate backup structure/decryption without writing DB:
   ```bash
   node scripts/drill-restore-backup.mjs <path-to-iti-db-backup.json>
   ```
4. Restore:
   ```bash
   node scripts/restore-db-backup.mjs <path-to-iti-db-backup.json>
   ```
5. Start the app and verify login/data.

## Restore (Uploads)
1. Stop the app (or ensure no writes).
2. Run:
   ```bash
   node scripts/restore-uploads-backup.mjs <path-to-iti-uploads-backup.zip>
   ```
3. Verify avatars/course files.

## Cron / manual
- Cron endpoint: `GET /api/cron/sync` with `Authorization: Bearer <CRON_SECRET>` (or `x-cron-secret`).
- Cron performs DB→Sheets backup sync and also writes local JSON/uploads backups.

## Drill checklist
- [ ] Confirm latest `iti-db-backup-*.json` exists and is readable.
- [ ] Run `node scripts/drill-restore-backup.mjs <backup>` (with `DB_BACKUP_ENCRYPTION_KEY` if encrypted).
- [ ] Confirm latest `iti-uploads-backup-*.zip` exists (if uploads used).
- [ ] Restore DB backup into a staging copy and verify key pages (login, dashboard, interviews, classroom, chat).
- [ ] Restore uploads zip into staging and verify avatar/file download.
- [ ] Confirm webhook target (if enabled) receives redacted payload unless explicitly configured for full restore.
