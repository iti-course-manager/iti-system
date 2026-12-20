import { afterEach, describe, expect, it, vi } from "vitest";
import { promises as fs } from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { chunkEntries, planBootRecovery, summarizeJobs, type PersistedJob } from "@/lib/sheetsWriteQueue";

describe("summarizeJobs", () => {
  it("counts jobs by status with a total", () => {
    expect(
      summarizeJobs([
        { status: "queued" },
        { status: "running" },
        { status: "done" },
        { status: "failed" },
        { status: "queued" },
      ]),
    ).toEqual({ queued: 2, running: 1, done: 1, failed: 1, total: 5 });
  });

  it("is all zeros for an empty queue", () => {
    expect(summarizeJobs([])).toEqual({ queued: 0, running: 0, done: 0, failed: 0, total: 0 });
  });
});

describe("chunkEntries", () => {
  it("splits entries into full-sized chunks plus a remainder", () => {
    const entries = Array.from({ length: 250 }, (_, i) => ({ range: `A${i}`, values: [["x"]] }));
    const chunks = chunkEntries(entries, 100);
    expect(chunks).toHaveLength(3);
    expect(chunks[0]).toHaveLength(100);
    expect(chunks[1]).toHaveLength(100);
    expect(chunks[2]).toHaveLength(50);
  });

  it("returns a single chunk when under the size", () => {
    const entries = [{ range: "A1", values: [["x"]] }];
    expect(chunkEntries(entries, 100)).toHaveLength(1);
  });

  it("returns no chunks for an empty list", () => {
    expect(chunkEntries([], 100)).toEqual([]);
  });

  it("preserves order across chunks", () => {
    const entries = Array.from({ length: 5 }, (_, i) => ({ range: `A${i}`, values: [[String(i)]] }));
    const flat = chunkEntries(entries, 2).flat();
    expect(flat.map((e) => e.range)).toEqual(["A0", "A1", "A2", "A3", "A4"]);
  });
});

function makePayload(n: number) {
  return Array.from({ length: n }, (_, i) => ({ range: `A${i}`, values: [[`v${i}`]] }));
}

describe("planBootRecovery", () => {
  const base: PersistedJob = {
    id: "job-1",
    label: "Bulk Pass",
    status: "running",
    total: 250,
    done: 100,
    failed: 0,
    position: 0,
    createdBy: "admin@x",
    updatedAt: 1000,
    createdAt: 900,
    entries: makePayload(250),
    spreadsheetId: "sheet-1",
    invalidateTabs: ["Form_Responses_1"],
    paceMs: 1200,
  };

  it("resumes interrupted jobs that carry a payload", () => {
    const { resume, orphaned, restore } = planBootRecovery(
      [base, { ...base, id: "job-2", status: "queued", done: 0 }],
      2000,
    );
    expect(restore).toHaveLength(0);
    expect(orphaned).toHaveLength(0);
    expect(resume).toHaveLength(2);
    expect(resume[0].status).toBe("queued");
    expect(resume[0].done).toBe(100);
    expect(resume[0].failed).toBe(0);
    expect(resume[0].error).toBeUndefined();
    expect(resume[0].updatedAt).toBe(2000);
  });

  it("fails legacy payload-less records honestly", () => {
    const { entries: _e, spreadsheetId: _s, ...legacy } = base;
    void _e;
    void _s;
    const { resume, orphaned } = planBootRecovery([legacy], 2000);
    expect(resume).toHaveLength(0);
    expect(orphaned).toHaveLength(1);
    expect(orphaned[0].status).toBe("failed");
    expect(orphaned[0].failed).toBe(150);
    expect(orphaned[0].error).toMatch(/restarted mid-write \(100 of 250 done\)/);
    expect(orphaned[0].updatedAt).toBe(2000);
  });

  it("restores terminal records untouched", () => {
    const done = { ...base, status: "done" as const, done: 250 };
    const failed = { ...base, status: "failed" as const, error: "boom" };
    const { restore, resume, orphaned } = planBootRecovery([done, failed], 2000);
    expect(restore).toHaveLength(2);
    expect(resume).toHaveLength(0);
    expect(orphaned).toHaveLength(0);
    expect(restore[0].updatedAt).toBe(1000);
    expect(restore[1].error).toBe("boom");
  });

  it("rebuilds chunks from the persisted done offset in order", () => {
    const { resume } = planBootRecovery([base], 2000);
    expect(resume).toHaveLength(1);
    // Boot rebuild is `entries.slice(done)` re-chunked: the remainder starts
    // exactly where the crash left off and keeps original order.
    const remaining = (resume[0].entries ?? []).slice(resume[0].done);
    expect(remaining).toHaveLength(150);
    expect(remaining[0].range).toBe("A100");
    const chunks = chunkEntries(remaining, 100);
    expect(chunks).toHaveLength(2);
    expect(chunks[0]).toHaveLength(100);
    expect(chunks[1]).toHaveLength(50);
    expect(chunks.flat().map((e) => e.range)).toEqual(
      remaining.map((e) => e.range),
    );
  });
});

describe("cross-bundle singleton", () => {
  const tmpLedger = path.join(os.tmpdir(), `sheets-jobs-test-${process.pid}.json`);

  function clearQueueStore() {
    delete (globalThis as unknown as { sheetsWriteQueueStore?: unknown })
      .sheetsWriteQueueStore;
  }

  afterEach(async () => {
    delete process.env.SHEETS_JOBS_LEDGER_PATH;
    clearQueueStore();
    try {
      await fs.unlink(tmpLedger);
    } catch {
      // Already gone — fine.
    }
  });

  it("shares job state across separately loaded module instances", async () => {
    process.env.SHEETS_JOBS_LEDGER_PATH = tmpLedger;
    const mod1 = await import("@/lib/sheetsWriteQueue");
    const { jobId } = mod1.enqueueBatchJob({
      label: "singleton probe",
      spreadsheetId: "test-sheet",
      entries: [{ range: "A1", values: [["x"]] }],
      createdBy: "test",
    });

    // Durability is awaitable — no wall-clock polling needed.
    await mod1.flushLedger();

    // Simulate a second bundle (dev HMR / route-vs-action split).
    await vi.resetModules();
    const mod2 = await import("@/lib/sheetsWriteQueue");
    const status = mod2.getJobStatus(jobId);
    expect(status).not.toBeNull();
    expect(status?.id).toBe(jobId);
  });

  it("persists the full entry payload so interrupted jobs are resumable", async () => {
    process.env.SHEETS_JOBS_LEDGER_PATH = tmpLedger;
    const mod1 = await import("@/lib/sheetsWriteQueue");
    const entries = Array.from({ length: 5 }, (_, i) => ({
      range: `B${i}`,
      values: [[`w${i}`]],
    }));
    const { jobId } = mod1.enqueueBatchJob({
      label: "payload probe",
      spreadsheetId: "sheet-9",
      entries,
      createdBy: "test",
      invalidateTabs: ["Form_Responses_1"],
    });

    // Durability is awaitable — read the ledger exactly once, no polling.
    await mod1.flushLedger();
    const raw = await fs.readFile(tmpLedger, "utf8");
    const record = (JSON.parse(raw) as PersistedJob[]).find((p) => p.id === jobId);
    expect(record?.spreadsheetId).toBe("sheet-9");
    expect(record?.invalidateTabs).toEqual(["Form_Responses_1"]);
    expect(record?.entries).toHaveLength(5);
    expect(record?.entries?.[0]).toEqual({ range: "B0", values: [["w0"]] });
  });

  it("retains full persisted entries across crash recovery so a second crash does not truncate the remainder", async () => {
    await fs.mkdir(path.dirname(tmpLedger), { recursive: true });
    const fullEntries = Array.from({ length: 250 }, (_, i) => ({
      range: `A${i}`,
      values: [[`v${i}`]],
    }));
    const crashed: PersistedJob = {
      id: "job-double-crash",
      label: "double crash test",
      status: "running",
      total: 250,
      done: 100,
      failed: 0,
      position: 0,
      createdBy: "admin@iti.local",
      createdAt: 1000,
      updatedAt: 1500,
      entries: fullEntries,
      spreadsheetId: "sheet-dc",
      chunkSize: 100,
      paceMs: 0,
      invalidateTabs: [],
    };
    await fs.writeFile(tmpLedger, JSON.stringify([crashed]), "utf8");
    delete (globalThis as unknown as { sheetsWriteQueueStore?: unknown })
      .sheetsWriteQueueStore;
    await vi.resetModules();
    process.env.SHEETS_JOBS_LEDGER_PATH = tmpLedger;
    const mod = await import("@/lib/sheetsWriteQueue");
    // Trigger ensureLedgerLoaded and let the ledger persist again (as runJob does).
    expect(mod.getJobStatus("job-double-crash")).not.toBeNull();
    await mod.flushLedger();
    const raw = await fs.readFile(tmpLedger, "utf8");
    const persisted = (JSON.parse(raw) as PersistedJob[]).find((j) => j.id === "job-double-crash");
    expect(persisted?.entries).toHaveLength(250);
  }, 15000);

  it("starts empty when the ledger is corrupt", async () => {
    await fs.mkdir(path.dirname(tmpLedger), { recursive: true });
    await fs.writeFile(tmpLedger, "not-json{{{", "utf8");
    // Force a cold boot so the corrupt file is actually read.
    delete (globalThis as unknown as { sheetsWriteQueueStore?: unknown })
      .sheetsWriteQueueStore;
    await vi.resetModules();
    process.env.SHEETS_JOBS_LEDGER_PATH = tmpLedger;
    const mod = await import("@/lib/sheetsWriteQueue");
    expect(mod.getJobStatus("job-that-never-existed")).toBeNull();
  }, 15000);
});
