import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { closeDb, getCollection, saveDb } from "@/lib/db";
import { claimSyncJob, enqueueSyncJob } from "@/lib/server/syncJobStore";

describe("syncJobStore expired lease reclaim", () => {
  let dir = "";
  let prevDbPath: string | undefined;

  beforeEach(async () => {
    prevDbPath = process.env.DB_PATH;
    dir = mkdtempSync(join(tmpdir(), "iti-syncjob-"));
    process.env.DB_PATH = join(dir, "iti.db.json");
    await closeDb(process.env.DB_PATH);
  });

  afterEach(async () => {
    if (process.env.DB_PATH) await closeDb(process.env.DB_PATH);
    if (prevDbPath === undefined) delete process.env.DB_PATH;
    else process.env.DB_PATH = prevDbPath;
    if (dir) rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  });

  it("reclaims a running job once its lease expires and refuses while lease is active", async () => {
    const { job } = await enqueueSyncJob({ idempotencyKey: "lease-test-1" });
    const first = await claimSyncJob(job.id, "worker-a", 60_000);
    expect(first?.status).toBe("running");
    expect(first?.lockedBy).toBe("worker-a");

    // Active lease must block a second worker.
    const blocked = await claimSyncJob(job.id, "worker-b", 60_000);
    expect(blocked).toBeNull();

    // Expire the lease manually.
    const col = await getCollection("sync_jobs");
    const doc = col.findOne({ id: job.id } as never) as Record<string, unknown>;
    doc.lockedUntil = new Date(Date.now() - 5_000).toISOString();
    col.update(doc as never);
    await saveDb();

    const reclaimed = await claimSyncJob(job.id, "worker-b", 60_000);
    expect(reclaimed?.status).toBe("running");
    expect(reclaimed?.lockedBy).toBe("worker-b");
    expect(reclaimed?.attemptCount).toBe(2);
  });
});
