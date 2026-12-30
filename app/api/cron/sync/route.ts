import { createCipheriv, createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { syncAllFromDbToSheets, syncSheetsSourceToDb } from "@/lib/db/migrate";
import { getCollection } from "@/lib/db";
import { pgDocumentsEnabled, listDocuments } from "@/lib/server/db/documentStore";
import { fetchSheetRowsDirect, getSettingsSpreadsheetId } from "@/lib/googleSheets";
import { hasDivergence, reconcileByKey, type ReconcileReport } from "@/lib/dbReconcile";
import { withRedisLock } from "@/lib/server/locks";
import { recordSyncJobState } from "@/lib/server/syncJobState";
import { enqueueSyncJob, claimSyncJob, completeSyncJob, failSyncJob, getSyncJobById } from "@/lib/server/syncJobStore";
import fs from "node:fs/promises";
import path from "node:path";


function redactBackupSecrets(data: Record<string, unknown[]>): Record<string, unknown[]> {
  const out: Record<string, unknown[]> = {};
  for (const [name, rows] of Object.entries(data)) {
    if (name === "users") {
      out[name] = rows.map((row) => {
        const r = { ...(row as Record<string, unknown>) };
        if ("password" in r) r.password = "[REDACTED]";
        if ("passwordHash" in r) r.passwordHash = "[REDACTED]";
        if ("resetToken" in r) r.resetToken = "[REDACTED]";
        if ("resetTokenExpiry" in r) r.resetTokenExpiry = "[REDACTED]";
        if ("tokenExpiry" in r) r.tokenExpiry = "[REDACTED]";
        return r;
      });
    } else if (name === "mobile_tokens") {
      out[name] = rows.map((row) => {
        const r = { ...(row as Record<string, unknown>) };
        if ("tokenHash" in r) r.tokenHash = "[REDACTED]";
        return r;
      });
    } else {
      out[name] = rows;
    }
  }
  return out;
}

function backupEncryptionKey(): Buffer | null {
  const raw = (process.env.DB_BACKUP_ENCRYPTION_KEY || "").trim();
  if (!raw) return null;
  return createHash("sha256").update(raw, "utf8").digest();
}

async function readCollectionRows(name: string): Promise<Record<string, unknown>[]> {
  if (pgDocumentsEnabled()) {
    return (await listDocuments(name)) as Record<string, unknown>[];
  }
  try {
    const col = await getCollection(name);
    return col.find() as Record<string, unknown>[];
  } catch {
    return [];
  }
}

function maybeEncryptBackupPayload(payload: string): { body: string; encrypted: boolean } {
  const key = backupEncryptionKey();
  if (!key) return { body: payload, encrypted: false };
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(payload, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    body: JSON.stringify({
      format: "iti-db-backup-encrypted-v1",
      alg: "aes-256-gcm",
      iv: iv.toString("base64"),
      tag: tag.toString("base64"),
      data: ciphertext.toString("base64"),
    }),
    encrypted: true,
  };
}

export const dynamic = "force-dynamic";

let syncInFlight = false;

function secretsMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * Scheduled sync job — runs at 2:00 AM server time.
 *
 * Protected by CRON_SECRET: the caller must send
 * `Authorization: Bearer <CRON_SECRET>` or the `x-cron-secret` header.
 */
async function runSyncJob(): Promise<NextResponse> {
  if (syncInFlight) {
    return NextResponse.json({ success: false, error: "Sync already in progress." }, { status: 409 });
  }

  syncInFlight = true;
  try {
    // 1) Ingest Sheets-source intake into DB (Google Form -> Form_Responses_1,
    // and round tabs). This is required because DB is the live read source but
    // form submissions land in Sheets.
    let pullSummary: Record<string, { migrated: number; error?: string }> = {};
    let pullErrors = "";
    try {
      pullSummary = await syncSheetsSourceToDb();
      pullErrors = Object.entries(pullSummary)
        .filter(([, c]) => c.error)
        .map(([k, c]) => `${k}: ${c.error}`)
        .join("; ");
    } catch (e) {
      pullErrors = e instanceof Error ? e.message : String(e);
    }

    // 2) Nightly backup: DB (primary) → Sheets.
    const pushSummary = await syncAllFromDbToSheets();
    const pushTotal = Object.values(pushSummary).reduce(
      (s, c) => s + c.migrated,
      0
    );
    const pushErrors = Object.entries(pushSummary)
      .filter(([, c]) => c.error)
      .map(([k, c]) => `${k}: ${c.error}`)
      .join("; ");

    // Divergence report (post-push): bounded settings-tab comparison so a
    // failed dual-write or external sheet edit surfaces instead of being
    // silently overwritten next run. Best-effort; never fails the sync.
    const divergence: Record<string, ReconcileReport> = {};
    try {
      const settingsId = getSettingsSpreadsheetId();
      const tabs: { tab: string; collection: string; dbKey: string; fields: string[]; sheetFieldIndices?: number[] }[] = [
        { tab: "SystemUsers", collection: "users", dbKey: "email", fields: ["email", "name", "role"], sheetFieldIndices: [0, 6, 2] },
        { tab: "RoundSettings", collection: "round_settings", dbKey: "round", fields: ["round"] },
        { tab: "FinalizedRounds", collection: "finalized_rounds", dbKey: "round", fields: ["round", "finalizedAt", "finalizedBy"] },
        { tab: "Courses", collection: "course_configs", dbKey: "course", fields: ["course", "displayName"] },
      ];
      for (const t of tabs) {
        const [col, sheetRows] = await Promise.all([
          readCollectionRows(t.collection),
          fetchSheetRowsDirect(settingsId, `'${t.tab}'!A:ZZ`).catch(() => [] as string[][]),
        ]);
        const report = reconcileByKey(col, sheetRows.slice(1), { dbKey: t.dbKey, sheetKeyIndex: 0, fields: t.fields, sheetFieldIndices: t.sheetFieldIndices });
        divergence[t.tab] = report;
        if (hasDivergence(report)) {
          console.error(`Cron divergence in ${t.tab}: onlyInDb=${report.onlyInDb.length} onlyInSheets=${report.onlyInSheets.length} differing=${report.differing.length}`);
        }
      }
    } catch (e) {
      console.error("Cron divergence check failed:", e);
    }

    // Local JSON snapshot backup (includes chat, which is DB-only).
    let localBackupFile: string | null = null;
    let localBackupError: string | null = null;
    try {
      const collections = [
        "users","applicants","enrollments","interview_assignments","round_settings","finalized_rounds","activity_log",
        "quiz_definitions","quiz_sections","quiz_questions","quiz_variants","course_quizzes","exam_attempts","certificates",
        "course_configs","manual_tasks","announcements","announcement_reads","chat_channels","chat_messages","chat_reads","sync_metadata","notification_logs","exam_appeals","sync_tab_state","exam_runtimes","role_definitions","site_settings","notifications","notification_prefs","chat_channel_members","chat_reactions","mobile_tokens","sync_jobs","course_profiles"
      ];
      const data: Record<string, unknown[]> = {};
      for (const name of collections) {
        try {
          const rows = await readCollectionRows(name);
          data[name] = rows.map((row) => {
            const clean = { ...row } as Record<string, unknown>;
            delete clean.$loki;
            delete clean.meta;
            return clean;
          });
        } catch { data[name] = []; }
      }
      const dir = path.join(process.cwd(), "data", "backups");
      await fs.mkdir(dir, { recursive: true });
      const stamp = new Date().toISOString().replace(/[:.]/g, "-");
      localBackupFile = path.join(dir, `iti-db-backup-${stamp}.json`);
      const payload = JSON.stringify({ exportedAt: new Date().toISOString(), collections: data }, null, 2);
      const local = maybeEncryptBackupPayload(payload);
      await fs.writeFile(localBackupFile, local.body, "utf8");
      // Keep only the newest 14 local backup snapshots.
      const files = (await fs.readdir(dir)).filter((f) => f.startsWith("iti-db-backup-") && f.endsWith(".json")).sort();
      const excess = files.slice(0, Math.max(0, files.length - 14));
      await Promise.all(excess.map((f) => fs.unlink(path.join(dir, f)).catch(() => undefined)));

      // Best-effort uploads backup (avatars/course files) as a zip alongside DB snapshot.
      try {
        const uploadsDir = path.join(process.cwd(), "uploads");
        const stat = await fs.stat(uploadsDir).catch(() => null);
        if (stat?.isDirectory()) {
          const zipPath = path.join(dir, `iti-uploads-backup-${stamp}.zip`);
          // Pure-JS stored ZIP (lib/zipStore): no child_process / PowerShell
          // string interpolation, cross-platform. Cap total size first.
          const { zipStore } = await import("@/lib/zipStore");
          const entries: { name: string; data: Buffer }[] = [];
          let totalBytes = 0;
          const walk = async (current: string, prefix: string): Promise<void> => {
            for (const name of await fs.readdir(current)) {
              const full = path.join(current, name);
              const info = await fs.stat(full).catch(() => null);
              if (!info) continue;
              if (info.isDirectory()) await walk(full, `${prefix}${name}/`);
              else if (totalBytes + info.size <= 100 * 1024 * 1024) {
                entries.push({ name: `${prefix}${name}`, data: await fs.readFile(full) });
                totalBytes += info.size;
              }
            }
          };
          await walk(uploadsDir, "");
          await fs.writeFile(zipPath, zipStore(entries));
          const zips = (await fs.readdir(dir)).filter((f) => f.startsWith("iti-uploads-backup-") && f.endsWith(".zip")).sort();
          const excessZips = zips.slice(0, Math.max(0, zips.length - 14));
          await Promise.all(excessZips.map((f) => fs.unlink(path.join(dir, f)).catch(() => undefined)));
        }
      } catch (e) {
        console.error("Cron uploads backup failed:", e);
      }

      // Optional off-host backup upload (configure DB_BACKUP_WEBHOOK_URL / DB_BACKUP_WEBHOOK_TOKEN).
      // By default webhook payload redacts sensitive auth/reset fields; set
      // DB_BACKUP_WEBHOOK_INCLUDE_SECRETS=true only for trusted restore targets.
      // If DB_BACKUP_ENCRYPTION_KEY is set, backup payload is AES-256-GCM encrypted at rest/in transit.
      const webhook = (process.env.DB_BACKUP_WEBHOOK_URL || "").trim();
      if (webhook) {
        const includeSecrets = process.env.DB_BACKUP_WEBHOOK_INCLUDE_SECRETS === "true";
        const plainWebhookPayload = includeSecrets
          ? payload
          : JSON.stringify({ exportedAt: new Date().toISOString(), collections: redactBackupSecrets(data) }, null, 2);
        const webhookPayload = maybeEncryptBackupPayload(plainWebhookPayload).body;
        const headers: Record<string, string> = { "Content-Type": "application/json" };
        const token = (process.env.DB_BACKUP_WEBHOOK_TOKEN || "").trim();
        if (token) headers.Authorization = `Bearer ${token}`;
        const controller = new AbortController();
        const t = setTimeout(() => controller.abort(), 15000);
        try {
          const res = await fetch(webhook, { method: "POST", headers, body: webhookPayload, signal: controller.signal });
          if (!res.ok) throw new Error(`Off-host backup upload failed: HTTP ${res.status}`);
        } finally {
          clearTimeout(t);
        }
      }
    } catch (e) {
      localBackupError = e instanceof Error ? e.message : "Local backup failed";
      console.error("Cron local DB backup failed:", e);
    }

    return NextResponse.json({
      success: pushErrors.length === 0 && !pullErrors && !localBackupError,
      pulled: Object.values(pullSummary).reduce((s, c) => s + (c.migrated || 0), 0),
      pullErrors: pullErrors || null,
      pushed: pushTotal,
      errors: pushErrors || null,
      localBackupFile: localBackupFile ? path.basename(localBackupFile) : null,
      localBackupError,
      divergence,
      ranAt: new Date().toISOString(),
    });
  } catch (error: unknown) {
    console.error("Cron sync job failed:", error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Sync job failed.",
        ranAt: new Date().toISOString(),
      },
      { status: 500 }
    );
  } finally {
    syncInFlight = false;
  }
}

async function runSyncJobTracked(idempotencyKey: string): Promise<NextResponse> {
  const workerId = `cron:${process.pid}:${randomBytes(4).toString("hex")}`;
  const startedAt = new Date();
  const { job, created } = await enqueueSyncJob({ type: "sheets_sync", idempotencyKey, maxAttempts: 5 });

  // Idempotency: if same key already succeeded/running, return durable status.
  if (!created) {
    if (job.status === "succeeded") {
      return NextResponse.json({ success: true, idempotent: true, jobId: job.id, status: job.status, result: job.result });
    }
    if (job.status === "running" && job.lockedUntil && new Date(job.lockedUntil).getTime() > Date.now()) {
      return NextResponse.json({ success: false, idempotent: true, jobId: job.id, status: job.status, error: "Sync already in progress." }, { status: 409 });
    }
    // failed/dead/expired lease: allow reclaim below.
  }

  const claimed = await claimSyncJob(job.id, workerId, 10 * 60_000);
  if (!claimed) {
    const latest = await getSyncJobById(job.id);
    return NextResponse.json({ success: false, idempotent: true, jobId: job.id, status: latest?.status ?? job.status, error: "Sync already in progress." }, { status: 409 });
  }

  await recordSyncJobState("cron-sync", { lastRunAt: startedAt, lastError: null, payload: { status: "running", jobId: claimed.id, attempt: claimed.attemptCount } }).catch(() => undefined);
  try {
    const res = await runSyncJob();
    const ok = res.status < 400;
    let payload: Record<string, unknown> = { status: ok ? "success" : "error", httpStatus: res.status };
    try {
      payload = { ...payload, ...(await res.clone().json() as Record<string, unknown>) };
    } catch { /* ignore */ }

    const succeeded = ok && payload.success !== false;

    if (succeeded) {
      await completeSyncJob(claimed.id, workerId, payload);
      await recordSyncJobState("cron-sync", {
        lastSuccessAt: new Date(),
        lastError: null,
        payload: { ...payload, jobId: claimed.id, attempt: claimed.attemptCount },
      }).catch(() => undefined);
      return NextResponse.json({ ...payload, jobId: claimed.id, attempt: claimed.attemptCount, idempotencyKey });
    }

    const errMsg = String((payload.error as string) || payload.errors || `HTTP ${res.status}`);
    const failed = await failSyncJob(claimed.id, workerId, errMsg);
    await recordSyncJobState("cron-sync", {
      lastError: errMsg,
      payload: { ...payload, jobId: claimed.id, attempt: claimed.attemptCount, status: failed?.status ?? "failed", nextRunAt: failed?.nextRunAt ?? null },
    }).catch(() => undefined);
    return NextResponse.json({ ...payload, jobId: claimed.id, attempt: claimed.attemptCount, status: failed?.status ?? "failed", nextRunAt: failed?.nextRunAt ?? null, idempotencyKey }, { status: res.status });
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : String(error);
    const failed = await failSyncJob(claimed.id, workerId, errMsg);
    await recordSyncJobState("cron-sync", {
      lastError: errMsg,
      payload: { status: failed?.status ?? "failed", jobId: claimed.id, attempt: claimed.attemptCount, nextRunAt: failed?.nextRunAt ?? null },
    }).catch(() => undefined);
    return NextResponse.json({ success: false, error: errMsg, jobId: claimed.id, attempt: claimed.attemptCount, status: failed?.status ?? "failed", nextRunAt: failed?.nextRunAt ?? null, idempotencyKey }, { status: 500 });
  }
}

export async function GET(req: Request): Promise<NextResponse> {
  const secret = process.env.CRON_SECRET;
  const authHeader = req.headers.get("authorization") || "";
  const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  const provided = bearer || (req.headers.get("x-cron-secret") || "").trim();

  if (!secret || !provided || !secretsMatch(provided, secret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const idempotencyKey = (req.headers.get("x-idempotency-key") || "").trim() || `cron-sync:${new Date().toISOString().slice(0, 13)}`; // hourly bucket

  // Multi-instance safety: when Redis is configured, require distributed lock.
  const locked = await withRedisLock("cron:sync", 10 * 60_000, () => runSyncJobTracked(idempotencyKey));
  if (!locked.acquired) {
    // No Redis configured => local in-process guard already handled inside runSyncJob.
    if (!process.env.REDIS_URL?.trim()) {
      return runSyncJobTracked(idempotencyKey);
    }
    return NextResponse.json({ success: false, error: "Sync already in progress." }, { status: 409 });
  }
  return locked.result;
}
