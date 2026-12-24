import { randomUUID } from "crypto";
import { promises as fs } from "node:fs";
import { readFileSync } from "node:fs";
import path from "node:path";
import { getAuthClient, invalidateTabCache } from "@/lib/googleSheets";
import { emitDashboardUpdate } from "@/lib/dashboardEvents";

/**
 * Serialized Sheets write queue.
 *
 * Concurrent users firing bulk writes in the same second used to stampede
 * the Sheets write quota (429s) — and the old 500-row cap hard-blocked big
 * rounds entirely. All bulk writes now flow through this process-wide FIFO
 * (concurrency 1): entries are split into paced values.batchUpdate chunks
 * (~50 writes/min, under quota) with per-chunk progress a progress bar can
 * poll. A 429 mid-job stops the job as failed with honest done/remaining
 * counts instead of retry-storming or silently reporting success.
 *
 * Durability: jobs (including their entry payloads) persist to a disk
 * ledger, so a dev-server restart or HMR reload no longer orphans in-flight
 * work — interrupted jobs resume automatically on boot. Rewrites are
 * idempotent (same values to same cells), so resuming is always safe.
 * LIMITATION: execution is still single-instance — two Node processes do
 * not share the mutex. The JobStatus shape stays serializable for a future
 * persistent store if that ever changes.
 */

export type BatchEntry = { range: string; values: string[][] };

export type JobStatusValue = "queued" | "running" | "done" | "failed";

export type JobStatus = {
  id: string;
  label: string;
  status: JobStatusValue;
  total: number;
  done: number;
  failed: number;
  /** Position in queue (0 = running or next). */
  position: number;
  error?: string;
  createdBy: string;
  updatedAt: number;
};

export const WRITE_CHUNK_SIZE = 100;
export const WRITE_PACE_MS = 1200;
const JOB_TTL_MS = 10 * 60_000;

/** Pure helper, unit-tested: split entries into ordered chunks. */
export function chunkEntries(entries: BatchEntry[], size: number): BatchEntry[][] {
  const chunks: BatchEntry[][] = [];
  for (let i = 0; i < entries.length; i += size) {
    chunks.push(entries.slice(i, i + size));
  }
  return chunks;
}

type JobRecord = JobStatus & {
  spreadsheetId: string;
  persistedEntries: BatchEntry[];
  chunks: BatchEntry[][];
  chunkSize: number;
  invalidateTabs: string[];
  paceMs: number;
  createdAt: number;
};

/**
 * Process-wide shared queue state.
 *
 * Next.js dev (Turbopack/HMR) instantiates server modules per bundle: the
 * server-action bundle that enqueues and the API-route bundle that serves
 * status polls MUST observe the same ledger, or every poll 404s with
 * "unknown job" and the FIFO mutex silently stops serializing. globalThis
 * is process-global, so it is the single source of truth across bundles —
 * same pattern as lib/emitter.ts.
 */
type QueueStore = {
  jobs: Map<string, JobRecord>;
  tail: Promise<void>;
  ledgerLoaded: boolean;
  /** Latest ledger flush — lets tests await durability deterministically. */
  lastPersist: Promise<void>;
  lastWriteAt: number;
};

const globalForQueue = globalThis as unknown as {
  sheetsWriteQueueStore?: QueueStore;
};

function freshStore(): QueueStore {
  return { jobs: new Map(), tail: Promise.resolve(), ledgerLoaded: false, lastPersist: Promise.resolve(), lastWriteAt: 0 };
}

function store(): QueueStore {
  if (!globalForQueue.sheetsWriteQueueStore) {
    globalForQueue.sheetsWriteQueueStore = freshStore();
  }
  return globalForQueue.sheetsWriteQueueStore;
}

/**
 * Disk ledger so jobs survive dev-server restarts and HMR reloads (which
 * wipe module state but share the process). Entry payloads ARE persisted —
 * that is what makes interrupted jobs resumable instead of merely
 * reportable. Stored under ./uploads (gitignored, backed up with
 * deployments). Override via SHEETS_JOBS_LEDGER_PATH (used by tests).
 */
function ledgerPath(): string {
  return (
    process.env.SHEETS_JOBS_LEDGER_PATH ??
    path.join(process.cwd(), "uploads", "sheets-jobs.json")
  );
}

export type PersistedJob = {
  id: string;
  label: string;
  status: JobStatusValue;
  total: number;
  done: number;
  failed: number;
  position: number;
  error?: string;
  createdBy: string;
  updatedAt: number;
  createdAt: number;
  /** Full entry payload — present for jobs written by the durable path. */
  entries?: BatchEntry[];
  spreadsheetId?: string;
  invalidateTabs?: string[];
  paceMs?: number;
  chunkSize?: number;
};

function toPersisted(record: JobRecord): PersistedJob {
  return {
    id: record.id,
    label: record.label,
    status: record.status,
    total: record.total,
    done: record.done,
    failed: record.failed,
    position: record.position,
    error: record.error,
    createdBy: record.createdBy,
    updatedAt: record.updatedAt,
    createdAt: record.createdAt,
    entries: record.persistedEntries,
    spreadsheetId: record.spreadsheetId,
    invalidateTabs: record.invalidateTabs,
    paceMs: record.paceMs,
    chunkSize: record.chunkSize,
  };
}

export type BootRecovery = {
  /** Terminal records: restored as-is so recent polls still resolve. */
  restore: PersistedJob[];
  /** Interrupted records with a usable payload: requeued on boot. */
  resume: PersistedJob[];
  /** Interrupted records WITHOUT a payload (legacy ledgers): failed honestly. */
  orphaned: PersistedJob[];
};

/**
 * Pure boot-recovery classifier (unit-tested): terminal records pass
 * through, interrupted records with payloads come back as queued work,
 * and payload-less legacy records fail with honest counts.
 */
export function planBootRecovery(entries: PersistedJob[], now: number): BootRecovery {
  const restore: PersistedJob[] = [];
  const resume: PersistedJob[] = [];
  const orphaned: PersistedJob[] = [];
  for (const entry of entries) {
    if (entry.status !== "queued" && entry.status !== "running") {
      restore.push(entry);
      continue;
    }
    const usable =
      Array.isArray(entry.entries) &&
      entry.entries.length > 0 &&
      typeof entry.spreadsheetId === "string" &&
      entry.spreadsheetId !== "";
    if (usable) {
      resume.push({
        ...entry,
        status: "queued",
        failed: 0,
        error: undefined,
        updatedAt: now,
      });
    } else {
      orphaned.push({
        ...entry,
        status: "failed",
        failed: entry.total - entry.done,
        error: `Server restarted mid-write (${entry.done} of ${entry.total} done) with no resumable payload. Re-run the action to complete the remainder.`,
        updatedAt: now,
      });
    }
  }
  return { restore, resume, orphaned };
}

/** Best-effort ledger write — serialized to avoid concurrent `.tmp` races. */
function persistLedger(): void {
  const s = store();
  s.lastPersist = s.lastPersist
    .catch(() => undefined)
    .then(async () => {
      // Windows file locks (AV scanners, concurrent readers) can transiently
      // fail the atomic rename — retry briefly instead of losing the flush.
      for (let attempt = 0; attempt < 3; attempt++) {
        let tmp: string | null = null;
        try {
          pruneFinished();
          const payload = [...store().jobs.values()].map(toPersisted);
          const file = ledgerPath();
          await fs.mkdir(path.dirname(file), { recursive: true });
          tmp = `${file}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`;
          await fs.writeFile(tmp, JSON.stringify(payload), "utf8");
          await fs.rename(tmp, file);
          return;
        } catch {
          if (tmp) await fs.unlink(tmp).catch(() => undefined);
          if (attempt < 2) await new Promise((r) => setTimeout(r, 50 * (attempt + 1)));
        }
      }
      // Ignore: in-memory queue remains authoritative.
    });
  s.lastPersist.catch(() => undefined);
}

/**
 * Awaits the latest ledger flush. Production never needs this (the queue is
 * authoritative in memory); tests use it to assert durability without
 * wall-clock polling.
 */
export function flushLedger(): Promise<void> {
  return store().lastPersist.catch(() => undefined);
}

function ensureLedgerLoaded(): void {
  const s = store();
  if (s.ledgerLoaded) return;
  s.ledgerLoaded = true;
  let parsed: unknown;
  try {
    const raw = readFileSync(ledgerPath(), "utf8");
    parsed = JSON.parse(raw);
  } catch {
    // No ledger yet (first boot) or unreadable — start empty.
    return;
  }
  if (!Array.isArray(parsed)) return;
  const now = Date.now();
  const { restore, resume, orphaned } = planBootRecovery(parsed as PersistedJob[], now);
  for (const entry of [...restore, ...orphaned]) {
    s.jobs.set(entry.id, {
      ...entry,
      spreadsheetId: entry.spreadsheetId ?? "",
      persistedEntries: entry.entries ?? [],
      chunks: [],
      chunkSize: entry.chunkSize ?? WRITE_CHUNK_SIZE,
      invalidateTabs: entry.invalidateTabs ?? [],
      paceMs: entry.paceMs ?? WRITE_PACE_MS,
    });
  }
  // Rebuilt records re-enter the FIFO oldest-first. `done` counts already
  // flushed entries, so the remainder starts exactly where the crash left
  // off; rewrites are idempotent, so replaying is always safe.
  const ordered = [...resume].sort((a, b) => a.createdAt - b.createdAt);
  let dirty = orphaned.length > 0;
  for (const entry of ordered) {
    const fullEntries = entry.entries ?? [];
    const remaining = fullEntries.slice(entry.done);
    if (remaining.length === 0) {
      // Everything had flushed before the crash; invalidate caches and treat as done.
      for (const tab of entry.invalidateTabs ?? []) invalidateTabCache(tab);
      s.jobs.set(entry.id, {
        ...entry,
        status: "done",
        persistedEntries: fullEntries,
        chunks: [],
        chunkSize: entry.chunkSize ?? WRITE_CHUNK_SIZE,
        spreadsheetId: entry.spreadsheetId ?? "",
        invalidateTabs: entry.invalidateTabs ?? [],
        paceMs: entry.paceMs ?? WRITE_PACE_MS,
      });
      dirty = true;
      continue;
    }
    const record: JobRecord = {
      ...entry,
      status: "queued",
      failed: 0,
      error: undefined,
      updatedAt: now,
      spreadsheetId: entry.spreadsheetId ?? "",
      persistedEntries: fullEntries,
      chunks: chunkEntries(remaining, entry.chunkSize ?? WRITE_CHUNK_SIZE),
      chunkSize: entry.chunkSize ?? WRITE_CHUNK_SIZE,
      invalidateTabs: entry.invalidateTabs ?? [],
      paceMs: entry.paceMs ?? WRITE_PACE_MS,
    };
    s.jobs.set(entry.id, record);
    s.tail = s.tail.then(() => runJob(record)).catch(() => undefined);
  }
  if (dirty) persistLedger();
}

function snapshot(record: JobRecord): JobStatus {
  const queuedAhead = [...store().jobs.values()]
    .filter((j) => j.status === "queued" && j.createdAt < record.createdAt)
    .length;
  return {
    id: record.id,
    label: record.label,
    status: record.status,
    total: record.total,
    done: record.done,
    failed: record.failed,
    position: record.status === "queued" ? queuedAhead : 0,
    error: record.error,
    createdBy: record.createdBy,
    updatedAt: record.updatedAt,
  };
}

function pruneFinished(): void {
  const s = store();
  const cutoff = Date.now() - JOB_TTL_MS;
  for (const [id, job] of s.jobs) {
    if ((job.status === "done" || job.status === "failed") && job.updatedAt < cutoff) {
      s.jobs.delete(id);
    }
  }
}

/** After queued Sheets writes land, refresh the DB copies of touched tabs (best-effort). */
async function refreshDbTabs(tabs: string[]): Promise<void> {
  if (tabs.length === 0) return;
  try {
    const migrate = await import("@/lib/db/migrate");
    await migrate.refreshTabsInDb(tabs);
  } catch (error) {
    console.error("Failed to refresh DB tabs after queued write:", error);
  }
}

async function runJob(record: JobRecord): Promise<void> {
  record.status = "running";
  record.updatedAt = Date.now();
  persistLedger();
  try {
    const sheets = await getAuthClient();
    const s = store();
    for (let i = 0; i < record.chunks.length; i++) {
      const waitMs = record.paceMs - (Date.now() - s.lastWriteAt);
      if (waitMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, waitMs));
      }
      s.lastWriteAt = Date.now();
      try {
        await sheets.spreadsheets.values.batchUpdate({
          spreadsheetId: record.spreadsheetId,
          requestBody: { valueInputOption: "USER_ENTERED", data: record.chunks[i] },
        });
        record.done += record.chunks[i].length;
      }
      catch (error: unknown) {
        // Fail fast with honest counts — the caller reports done/remaining
        // and the user re-runs for the remainder. Never retry-storm a 429.
        const remaining = record.total - record.done;
        record.failed = remaining;
        record.error =
          error instanceof Error
            ? `${error.message} (wrote ${record.done} of ${record.total}; ${remaining} remaining)`
            : `Write failed (wrote ${record.done} of ${record.total}; ${remaining} remaining)`;
        record.updatedAt = Date.now();
        // Partial writes are live — invalidate first so the refresh that
        // follows the terminal state can never read stale (same ordering as
        // the success path below).
        for (const tab of record.invalidateTabs) invalidateTabCache(tab);
        await refreshDbTabs(record.invalidateTabs);
        record.status = "failed";
        persistLedger();
        emitDashboardUpdate("write-job");
        return;
      }
      record.updatedAt = Date.now();
      persistLedger();
    }
    // Invalidate BEFORE marking terminal states: polls that observe
    // done/failed must already see fresh reads on the following refresh.
    for (const tab of record.invalidateTabs) invalidateTabCache(tab);
    await refreshDbTabs(record.invalidateTabs);
    record.status = "done";
    record.updatedAt = Date.now();
    persistLedger();
    emitDashboardUpdate("write-job");
  } catch (error: unknown) {
    for (const tab of record.invalidateTabs) invalidateTabCache(tab);
    record.failed = Math.max(0, record.total - record.done);
    record.status = "failed";
    record.error = error instanceof Error ? error.message : "Write job failed";
    record.updatedAt = Date.now();
    persistLedger();
    emitDashboardUpdate("write-job");
  }
}

/**
 * Enqueue a chunked batch write. Returns immediately with the job ID; the
 * worker chain picks it up in FIFO order. Throws only for empty entry lists
 * (validate everything else before calling).
 */
export function enqueueBatchJob(opts: {
  label: string;
  spreadsheetId: string;
  entries: BatchEntry[];
  createdBy: string;
  invalidateTabs?: string[];
  chunkSize?: number;
  paceMs?: number;
}): { jobId: string; total: number } {
  if (opts.entries.length === 0) throw new Error("Nothing to write");
  ensureLedgerLoaded();
  pruneFinished();
  const id = `job-${randomUUID()}`;
  const record: JobRecord = {
    id,
    label: opts.label,
    status: "queued",
    total: opts.entries.length,
    done: 0,
    failed: 0,
    position: 0,
    createdBy: opts.createdBy,
    updatedAt: Date.now(),
    spreadsheetId: opts.spreadsheetId,
    persistedEntries: [...opts.entries],
    chunks: chunkEntries(opts.entries, opts.chunkSize ?? WRITE_CHUNK_SIZE),
    chunkSize: opts.chunkSize ?? WRITE_CHUNK_SIZE,
    invalidateTabs: opts.invalidateTabs ?? [],
    paceMs: opts.paceMs ?? WRITE_PACE_MS,
    createdAt: Date.now(),
  };
  const s = store();
  s.jobs.set(id, record);
  persistLedger();
  s.tail = s.tail.then(() => runJob(record)).catch(() => undefined);
  // Unblock the chain even if a job throws outside its own try/catch.
  s.tail.catch(() => undefined);
  return { jobId: id, total: record.total };
}

export function getJobStatus(jobId: string): JobStatus | null {
  ensureLedgerLoaded();
  const record = store().jobs.get(jobId);
  return record ? snapshot(record) : null;
}

export type QueueSummary = {
  queued: number;
  running: number;
  done: number;
  failed: number;
  total: number;
};

/** Pure counter behind getQueueSummary — unit-tested, no store access. */
export function summarizeJobs(jobs: Pick<JobStatus, "status">[]): QueueSummary {
  const summary: QueueSummary = { queued: 0, running: 0, done: 0, failed: 0, total: jobs.length };
  for (const job of jobs) summary[job.status]++;
  return summary;
}

/**
 * Aggregate queue state for the dashboard sync chip. Counts only — no
 * labels, creators, or ranges cross the boundary, so every role may read it.
 */
export function getQueueSummary(): QueueSummary {
  ensureLedgerLoaded();
  pruneFinished();
  return summarizeJobs([...store().jobs.values()]);
}
