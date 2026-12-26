import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { syncAllFromDbToSheets } from "@/lib/db/migrate";
import { getCollection } from "@/lib/db";
import fs from "node:fs/promises";
import path from "node:path";


function redactBackupSecrets(data: Record<string, unknown[]>): Record<string, unknown[]> {
  const out: Record<string, unknown[]> = {};
  for (const [name, rows] of Object.entries(data)) {
    if (name === "users") {
      out[name] = rows.map((row) => {
        const r = { ...(row as Record<string, unknown>) };
        if ("password" in r) r.password = "[REDACTED]";
        if ("resetToken" in r) r.resetToken = "[REDACTED]";
        if ("resetTokenExpiry" in r) r.resetTokenExpiry = "[REDACTED]";
        return r;
      });
    } else {
      out[name] = rows;
    }
  }
  return out;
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
export async function GET(req: Request): Promise<NextResponse> {
  const secret = process.env.CRON_SECRET;
  const authHeader = req.headers.get("authorization") || "";
  const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  const provided = bearer || (req.headers.get("x-cron-secret") || "").trim();

  if (!secret || !provided || !secretsMatch(provided, secret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (syncInFlight) {
    return NextResponse.json({ success: false, error: "Sync already in progress." }, { status: 409 });
  }

  syncInFlight = true;
  try {
    // Nightly backup: DB (primary) → Sheets.
    const pushSummary = await syncAllFromDbToSheets();
    const pushTotal = Object.values(pushSummary).reduce(
      (s, c) => s + c.migrated,
      0
    );
    const pushErrors = Object.entries(pushSummary)
      .filter(([, c]) => c.error)
      .map(([k, c]) => `${k}: ${c.error}`)
      .join("; ");

    // Local JSON snapshot backup (includes chat, which is DB-only).
    let localBackupFile: string | null = null;
    let localBackupError: string | null = null;
    try {
      const collections = [
        "users","applicants","enrollments","interview_assignments","round_settings","finalized_rounds","activity_log",
        "quiz_definitions","quiz_sections","quiz_questions","quiz_variants","course_quizzes","exam_attempts","certificates",
        "course_configs","manual_tasks","announcements","announcement_reads","chat_channels","chat_messages","chat_reads","sync_metadata"
      ];
      const data: Record<string, unknown[]> = {};
      for (const name of collections) {
        try {
          const col = await getCollection(name);
          data[name] = (col.find() as Record<string, unknown>[]).map((row) => {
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
      await fs.writeFile(localBackupFile, payload, "utf8");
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
          const { execFile } = await import("node:child_process");
          const { promisify } = await import("node:util");
          const execFileAsync = promisify(execFile);
          // Windows: use PowerShell Compress-Archive; fallback to tar if available.
          try {
            await execFileAsync("powershell", ["-NoProfile", "-Command", `Compress-Archive -Path '${uploadsDir}\*' -DestinationPath '${zipPath}' -Force`], { windowsHide: true, timeout: 60000 });
          } catch {
            await execFileAsync("tar", ["-a", "-cf", zipPath, "-C", uploadsDir, "."], { windowsHide: true, timeout: 60000 });
          }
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
      const webhook = (process.env.DB_BACKUP_WEBHOOK_URL || "").trim();
      if (webhook) {
        const includeSecrets = process.env.DB_BACKUP_WEBHOOK_INCLUDE_SECRETS === "true";
        const webhookPayload = includeSecrets
          ? payload
          : JSON.stringify({ exportedAt: new Date().toISOString(), collections: redactBackupSecrets(data) }, null, 2);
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
      success: pushErrors.length === 0 && !localBackupError,
      pushed: pushTotal,
      errors: pushErrors || null,
      localBackupFile: localBackupFile ? path.basename(localBackupFile) : null,
      localBackupError,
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
