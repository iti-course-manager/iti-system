import { randomUUID } from "crypto";
import { getAuthClient, invalidateTabCache } from "@/lib/googleSheets";

/**
 * Serialized Sheets write queue.
 *
 * Concurrent users firing bulk writes in the same second used to stampede
 * the Sheets write quota (429s) — and the old 500-row cap hard-blocked big
 * rounds entirely. All bulk writes now flow through this in-process FIFO
 * (concurrency 1): entries are split into paced values.batchUpdate chunks
 * (~50 writes/min, under quota) with per-chunk progress a progress bar can
 * poll. A 429 mid-job stops the job as failed with honest done/remaining
 * counts instead of retry-storming or silently reporting success.
 *
 * LIMITATION: in-process only — correct on a single Node instance
 * (dev / self-hosted). Multi-instance/serverless deployments would need a
 * persistent job store; the JobStatus shape is kept serializable for that.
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
  chunks: BatchEntry[][];
  invalidateTabs: string[];
  paceMs: number;
  createdAt: number;
};

const jobs = new Map<string, JobRecord>();
// Promise-chain mutex: each job starts only after the previous settles.
let tail: Promise<void> = Promise.resolve();

function snapshot(record: JobRecord): JobStatus {
  const queuedAhead = [...jobs.values()]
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
  const cutoff = Date.now() - JOB_TTL_MS;
  for (const [id, job] of jobs) {
    if ((job.status === "done" || job.status === "failed") && job.updatedAt < cutoff) {
      jobs.delete(id);
    }
  }
}

async function runJob(record: JobRecord): Promise<void> {
  record.status = "running";
  record.updatedAt = Date.now();
  try {
    const sheets = await getAuthClient();
    for (let i = 0; i < record.chunks.length; i++) {
      if (i > 0) {
        await new Promise((resolve) => setTimeout(resolve, record.paceMs));
      }
      try {
        await sheets.spreadsheets.values.batchUpdate({
          spreadsheetId: record.spreadsheetId,
          requestBody: { valueInputOption: "USER_ENTERED", data: record.chunks[i] },
        });
        record.done += record.chunks[i].length;
      } catch (error: unknown) {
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
        record.status = "failed";
        return;
      }
      record.updatedAt = Date.now();
    }
    // Invalidate BEFORE marking terminal states: polls that observe
    // done/failed must already see fresh reads on the following refresh.
    for (const tab of record.invalidateTabs) invalidateTabCache(tab);
    record.status = "done";
    record.updatedAt = Date.now();
  } catch (error: unknown) {
    for (const tab of record.invalidateTabs) invalidateTabCache(tab);
    record.status = "failed";
    record.error = error instanceof Error ? error.message : "Write job failed";
    record.updatedAt = Date.now();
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
    chunks: chunkEntries(opts.entries, opts.chunkSize ?? WRITE_CHUNK_SIZE),
    invalidateTabs: opts.invalidateTabs ?? [],
    paceMs: opts.paceMs ?? WRITE_PACE_MS,
    createdAt: Date.now(),
  };
  jobs.set(id, record);
  tail = tail.then(() => runJob(record)).catch(() => undefined);
  return { jobId: id, total: record.total };
}

export function getJobStatus(jobId: string): JobStatus | null {
  const record = jobs.get(jobId);
  return record ? snapshot(record) : null;
}
