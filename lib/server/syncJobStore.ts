import { randomUUID } from "node:crypto";
import { pgDocumentsEnabled, upsertDocument, listDocuments } from "@/lib/server/db/documentStore";
import { getCollection, saveDb } from "@/lib/db";

export type SyncJobStatus = "queued" | "running" | "succeeded" | "failed" | "dead";
export type SyncJobType = "sheets_sync";

export type SyncJob = {
  id: string;
  type: SyncJobType;
  idempotencyKey: string;
  status: SyncJobStatus;
  attemptCount: number;
  maxAttempts: number;
  nextRunAt: string;
  lockedBy: string | null;
  lockedUntil: string | null;
  lastError: string | null;
  result: Record<string, unknown> | null;
  createdAt: string;
  updatedAt: string;
};

const COLLECTION = "sync_jobs";

function nowIso() {
  return new Date().toISOString();
}

function asJob(v: unknown): SyncJob | null {
  if (!v || typeof v !== "object") return null;
  const r = v as Record<string, unknown>;
  if (typeof r.id !== "string" || typeof r.idempotencyKey !== "string") return null;
  return {
    id: r.id,
    type: (r.type as SyncJobType) || "sheets_sync",
    idempotencyKey: r.idempotencyKey,
    status: (r.status as SyncJobStatus) || "queued",
    attemptCount: Number(r.attemptCount || 0),
    maxAttempts: Number(r.maxAttempts || 5),
    nextRunAt: String(r.nextRunAt || nowIso()),
    lockedBy: (r.lockedBy as string | null) ?? null,
    lockedUntil: (r.lockedUntil as string | null) ?? null,
    lastError: (r.lastError as string | null) ?? null,
    result: (r.result as Record<string, unknown> | null) ?? null,
    createdAt: String(r.createdAt || nowIso()),
    updatedAt: String(r.updatedAt || nowIso()),
  };
}

async function readAllJobs(): Promise<SyncJob[]> {
  if (pgDocumentsEnabled()) {
    const docs = await listDocuments(COLLECTION);
    return docs.map(asJob).filter((j): j is SyncJob => Boolean(j));
  }
  const col = await getCollection(COLLECTION);
  return (col.find() as Record<string, unknown>[]).map(asJob).filter((j): j is SyncJob => Boolean(j));
}

async function writeJob(job: SyncJob): Promise<void> {
  if (pgDocumentsEnabled()) {
    await upsertDocument(COLLECTION, job.id, job as unknown as Record<string, unknown>);
    return;
  }
  const col = await getCollection(COLLECTION);
  const existing = col.findOne({ id: job.id } as object) as Record<string, unknown> | null;
  if (existing) col.update({ ...existing, ...job });
  else col.insert(job as unknown as Record<string, unknown>);
  await saveDb();
}

export async function enqueueSyncJob(input: {
  type?: SyncJobType;
  idempotencyKey: string;
  maxAttempts?: number;
}): Promise<{ job: SyncJob; created: boolean }> {
  const jobs = await readAllJobs();
  const existing = jobs.find((j) => j.idempotencyKey === input.idempotencyKey);
  if (existing) return { job: existing, created: false };
  const now = nowIso();
  const job: SyncJob = {
    id: randomUUID(),
    type: input.type ?? "sheets_sync",
    idempotencyKey: input.idempotencyKey,
    status: "queued",
    attemptCount: 0,
    maxAttempts: Math.max(1, input.maxAttempts ?? 5),
    nextRunAt: now,
    lockedBy: null,
    lockedUntil: null,
    lastError: null,
    result: null,
    createdAt: now,
    updatedAt: now,
  };
  await writeJob(job);
  return { job, created: true };
}

export async function claimSyncJob(jobId: string, workerId: string, leaseMs = 10 * 60_000): Promise<SyncJob | null> {
  const jobs = await readAllJobs();
  const job = jobs.find((j) => j.id === jobId);
  if (!job) return null;
  const now = Date.now();
  const leaseActive = job.lockedUntil && new Date(job.lockedUntil).getTime() > now && job.status === "running";
  if (leaseActive) return null;
  const reclaimableExpired = job.status === "running" && !leaseActive;
  if (!(job.status === "queued" || job.status === "failed" || reclaimableExpired)) return null;
  if (!reclaimableExpired && new Date(job.nextRunAt).getTime() > now) return null;
  const claimed: SyncJob = {
    ...job,
    status: "running",
    lockedBy: workerId,
    lockedUntil: new Date(now + leaseMs).toISOString(),
    attemptCount: job.attemptCount + 1,
    updatedAt: new Date(now).toISOString(),
  };
  await writeJob(claimed);
  // Re-read to reduce double-claim window; if another worker won, return null.
  const after = (await readAllJobs()).find((j) => j.id === jobId);
  if (after?.lockedBy === workerId && after?.status === "running") return after;
  return null;
}

export async function completeSyncJob(jobId: string, workerId: string, result: Record<string, unknown>): Promise<void> {
  const jobs = await readAllJobs();
  const job = jobs.find((j) => j.id === jobId);
  if (!job || job.lockedBy !== workerId) return;
  await writeJob({
    ...job,
    status: "succeeded",
    lockedBy: null,
    lockedUntil: null,
    lastError: null,
    result,
    updatedAt: nowIso(),
  });
}

function backoffMs(attempt: number): number {
  // 30s, 2m, 5m, 10m, 15m...
  const steps = [30_000, 120_000, 300_000, 600_000, 900_000];
  return steps[Math.min(attempt - 1, steps.length - 1)] ?? 900_000;
}

export async function failSyncJob(jobId: string, workerId: string, error: string): Promise<SyncJob | null> {
  const jobs = await readAllJobs();
  const job = jobs.find((j) => j.id === jobId);
  if (!job || job.lockedBy !== workerId) return null;
  const dead = job.attemptCount >= job.maxAttempts;
  const next: SyncJob = {
    ...job,
    status: dead ? "dead" : "failed",
    lockedBy: null,
    lockedUntil: null,
    lastError: error.slice(0, 1000),
    nextRunAt: dead ? job.nextRunAt : new Date(Date.now() + backoffMs(job.attemptCount)).toISOString(),
    updatedAt: nowIso(),
  };
  await writeJob(next);
  return next;
}

export async function getSyncJobById(jobId: string): Promise<SyncJob | null> {
  const jobs = await readAllJobs();
  return jobs.find((j) => j.id === jobId) ?? null;
}
