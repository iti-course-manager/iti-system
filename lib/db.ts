/**
 * lib/db.ts — Embedded document database + persistence (P8 DB migration).
 *
 * Uses lokijs (pure JavaScript embedded database) — no native compilation,
 * no WebAssembly, works on any machine running Node. Data is persisted as a
 * JSON file on disk (`./data/iti.db.json` by default), backed up with
 * deployments.
 *
 * The embedded DB is the live source of truth; Google Sheets is the backup.
 * Reads are DB-first (populate-through from Sheets on first read). Push DB→Sheets
 * overwrites backup tabs (syncAllFromDbToSheets via the admin sync page)
 * Pull Sheets→DB restores.
 *
 * Server-only: imports `lokijs` + Node `fs`. Never import from client
 * components.
 *
 * Database path: `DB_PATH` env var, defaulting to `./data/iti.db.json`.
 *
 * Collections map 1:1 to the former Sheets tabs:
 *   users, applicants, enrollments, interview_assignments,
 *   round_settings, finalized_rounds, activity_log,
 *   quiz_definitions, quiz_sections, quiz_questions, quiz_variants,
 *   course_quizzes, exam_attempts, certificates, course_configs, manual_tasks,
 *   announcements, announcement_reads, chat_channels, chat_channel_members,
 *   chat_messages, chat_reads, sync_metadata
 */

import Loki from "lokijs";
import { existsSync, mkdirSync, readFileSync, renameSync } from "node:fs";
import { rename, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";

const DEFAULT_DB_PATH = join(process.cwd(), "data", "iti.db.json");

// All collections and their unique indexes (for upsert semantics).
const COLLECTIONS: Record<string, string[]> = {
  users: ["email"],
  applicants: ["rowNumber"],
  enrollments: ["id"],
  interview_assignments: ["id"],
  round_settings: ["round"],
  finalized_rounds: ["round"],
  activity_log: [],
  quiz_definitions: ["quizId"],
  quiz_sections: ["sectionId"],
  quiz_questions: ["questionId"],
  quiz_variants: ["variantId"],
  course_quizzes: ["course"],
  exam_attempts: ["attemptId"],
  certificates: ["certificateId"],
  course_configs: ["course"],
  manual_tasks: ["id"],
  announcements: ["id"],
  announcement_reads: [],
  chat_channels: ["id", "key"],
  chat_channel_members: [],
  chat_messages: ["id"],
  chat_reads: [],
  sync_metadata: ["key"],
  notification_logs: ["id"],
  exam_appeals: ["id"],
  sync_tab_state: ["id"],
  role_definitions: ["code"],
  mobile_tokens: ["id", "tokenHash"],
  mobile_nonces: ["nonceHash"],
  site_settings: ["id"],
};

const globalForDb = globalThis as unknown as {
  __itiLoki?: Loki | null;
  __itiDbPath?: string | null;
};

let saveHandle: NodeJS.Timeout | null = null;

function getLokiRef(): Loki | null {
  return globalForDb.__itiLoki ?? null;
}
function setLokiRef(db: Loki | null, path: string | null): void {
  globalForDb.__itiLoki = db;
  globalForDb.__itiDbPath = path;
}

function resolveDbPath(dbPath?: string): string {
  return dbPath || process.env.DB_PATH || DEFAULT_DB_PATH;
}

function ensureDir(filePath: string): void {
  const dir = join(filePath, "..");
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }
}

export async function getDb(dbPath?: string): Promise<Loki> {
  const path = resolveDbPath(dbPath);
  const existing = getLokiRef();
  if (existing && globalForDb.__itiDbPath === path) return existing;

  ensureDir(path);

  let db: Loki;
  if (existsSync(path)) {
    try {
      const serialized = readFileSync(path, "utf-8");
      // Loki's loadJSON silently accepts valid JSON with the wrong shape
      // (loads zero collections), so validate the serialized structure
      // explicitly — anything else goes through the preserve-and-restart path.
      const parsed: unknown = JSON.parse(serialized);
      if (
        !parsed ||
        typeof parsed !== "object" ||
        !Array.isArray((parsed as { collections?: unknown }).collections)
      ) {
        throw new Error("DB file is not a LokiJS serialized database");
      }
      db = new Loki(path, { autoload: false, autosave: false });
      db.loadJSON(serialized);
    } catch (error) {
      const errCode = (error as NodeJS.ErrnoException)?.code;
      if (errCode === "EBUSY" || errCode === "EPERM" || errCode === "EACCES") {
        // Transient I/O contention: fail loudly instead of starting empty.
        throw error;
      }
      console.error("Failed to load DB file, starting empty in memory:", error);
      // Preserve ANY unreadable file (bad JSON, valid JSON with the wrong
      // shape, etc.) instead of letting the next save overwrite it with an
      // empty database.
      try {
        renameSync(path, `${path}.corrupt-${Date.now()}`);
      } catch (renameError) {
        console.error("Failed to preserve corrupt DB file:", renameError);
      }
      db = new Loki(path, { autoload: false, autosave: false });
    }
  } else {
    db = new Loki(path, { autoload: false, autosave: false });
  }

  // Register all collections with their unique indexes (idempotent).
  for (const [name, unique] of Object.entries(COLLECTIONS)) {
    if (!db.getCollection(name)) {
      db.addCollection(name, { unique });
    }
  }

  setLokiRef(db, path);
  return db;
}

/**
 * Persist the in-memory database to disk. Call after any batch of writes.
 */
const globalForSave = globalThis as unknown as { __itiDbSaveChain?: Promise<void> };

export async function saveDb(dbPath?: string): Promise<void> {
  const prev = globalForSave.__itiDbSaveChain ?? Promise.resolve();
  const next = prev
    .catch(() => undefined)
    .then(async () => {
      const db = await getDb(dbPath);
      const path = resolveDbPath(dbPath);
      ensureDir(path);
      const serialized = db.serialize();
      for (let attempt = 0; attempt < 3; attempt++) {
        const tmpPath = `${path}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`;
        try {
          // Async I/O: serializing the whole DB is O(n) CPU, but the disk
          // write must not block the event loop (was writeFileSync).
          await writeFile(tmpPath, serialized, "utf-8");
          await rename(tmpPath, path);
          return;
        } catch (error) {
          try { await unlink(tmpPath); } catch {}
          if (attempt === 2) throw error;
          await new Promise((r) => setTimeout(r, 50 * (attempt + 1)));
        }
      }
    });
  globalForSave.__itiDbSaveChain = next.catch(() => undefined);
  return next;
}

/**
 * Autosave throttle: after a write, schedule a save within `ms` (default 2s).
 * Multiple writes coalesce into a single disk write.
 */
let autosavePending = false;
export function scheduleAutosave(dbPath?: string, ms: number = 2000): void {
  if (autosavePending) return;
  autosavePending = true;
  saveHandle = setTimeout(async () => {
    autosavePending = false;
    saveHandle = null;
    try {
      await saveDb(dbPath);
    } catch (error) {
      console.error("Failed to autosave DB:", error);
    }
  }, ms);
}

export async function closeDb(dbPath?: string): Promise<void> {
  autosavePending = false;
  if (saveHandle) {
    clearTimeout(saveHandle);
    saveHandle = null;
  }
  await saveDb(dbPath);
  setLokiRef(null, null);
}

export type Db = Loki;
export type LokiCollection = Parameters<Loki["getCollection"]>[0] extends string
  ? ReturnType<Loki["getCollection"]>
  : never;

/**
 * Get a named collection, creating it if missing (idempotent).
 */
export async function getCollection(
  name: string,
  dbPath?: string
): Promise<ReturnType<Loki["getCollection"]>> {
  const db = await getDb(dbPath);
  let col = db.getCollection(name);
  if (!col) {
    const unique = COLLECTIONS[name];
    col = db.addCollection(name, { unique: unique || [] });
  }
  return col;
}

/** All registered collection names. */
export const collectionNames: string[] = Object.keys(COLLECTIONS);

/* ========================================================================
   DB-based CRUD per collection (used by migration + feature migration)
   ======================================================================== */

export async function createInterviewAssignmentInDb(
  assignment: Record<string, unknown>,
  persist = true,
): Promise<void> {
  const col = await getCollection("interview_assignments");
  const existing = col.findOne({ id: assignment.id } as never);
  if (existing) {
    col.update({ ...existing, ...assignment });
  } else {
    col.insert(assignment);
  }
  if (persist) await saveDb();
}

export async function upsertRoundSettingInDb(
  setting: Record<string, unknown>,
  persist = true,
): Promise<void> {
  const col = await getCollection("round_settings");
  const existing = col.findOne({ round: setting.round } as never);
  if (existing) {
    col.update({ ...existing, ...setting });
  } else {
    col.insert(setting);
  }
  if (persist) await saveDb();
}

export async function upsertCourseQuizInDb(
  quiz: Record<string, unknown>,
  persist = true,
): Promise<void> {
  const col = await getCollection("course_quizzes");
  const existing = col.findOne({ course: quiz.course } as never);
  if (existing) {
    col.update({ ...existing, ...quiz });
  } else {
    col.insert(quiz);
  }
  if (persist) await saveDb();
}

export async function upsertExamAttemptInDb(
  attempt: Record<string, unknown>,
  persist = true,
): Promise<void> {
  const col = await getCollection("exam_attempts");
  const existing = col.findOne({ attemptId: attempt.attemptId } as never);
  if (existing) {
    col.update({ ...existing, ...attempt });
  } else {
    col.insert(attempt);
  }
  if (persist) await saveDb();
}

export async function upsertCertificateInDb(
  cert: Record<string, unknown>,
  persist = true,
): Promise<void> {
  const col = await getCollection("certificates");
  const existing = col.findOne({ certificateId: cert.certificateId } as never);
  if (existing) {
    col.update({ ...existing, ...cert });
  } else {
    col.insert(cert);
  }
  if (persist) await saveDb();
}

export async function upsertActivityLogInDb(
  log: Record<string, unknown>,
  persist = true,
): Promise<void> {
  const col = await getCollection("activity_log");
  // Activity log entries are append-only; deduplicate by (at, actor, action, round, detail).
  const query: Record<string, unknown> = {
    at: log.at ?? log.timestamp,
    actor: log.actor,
    action: log.action,
    round: log.round ?? "",
    detail: log.detail ?? "",
  };
  const existing = col.findOne(query as never);
  if (!existing) {
    col.insert(log);
    if (persist) await saveDb();
  }
}

export async function deleteInterviewAssignmentInDb(id: string): Promise<void> {
  const col = await getCollection("interview_assignments");
  col.findAndRemove({ id } as never);
  await saveDb();
}

// ========================================================================
// Registration + round-table rows (DB-primary since the Sheets flip)
// ========================================================================

export type DbSheetData = {
  headers: string[];
  /** Data rows only (header excluded); sheet row = index + 2. */
  rows: string[][];
};

function cloneRows(rows: string[][]): string[][] {
  return rows.map((r) => r.map((c) => String(c ?? "")));
}

async function upsertSyncMeta(key: string, patch: Record<string, unknown>): Promise<void> {
  const col = await getCollection("sync_metadata");
  const existing = col.findOne({ key } as never) as Record<string, unknown> | null;
  const doc = { ...(existing ?? {}), ...patch, key, updatedAt: new Date().toISOString() };
  if (existing) col.update(doc as never);
  else col.insert(doc as never);
}

async function getSyncMeta(key: string): Promise<Record<string, unknown> | null> {
  const col = await getCollection("sync_metadata");
  return (col.findOne({ key } as never) as Record<string, unknown> | null) ?? null;
}

/** Registration rows from DB (null when never synced). */
export async function getDbRegistration(): Promise<DbSheetData | null> {
  const meta = await getSyncMeta("registration");
  if (!meta) return null;
  const col = await getCollection("applicants");
  const docs = (col.find() as { rowNumber?: number; cells?: string[] }[]).sort(
    (a, b) => (a.rowNumber ?? 0) - (b.rowNumber ?? 0),
  );
  return {
    headers: Array.isArray(meta.headers) ? (meta.headers as string[]) : [],
    rows: docs.map((d) => cloneRows([d.cells ?? []])[0]!),
  };
}

/** Persist registration rows (data rows, header excluded) + headers when given. */
export async function saveDbRegistration(
  headers: string[] | null,
  rows: string[][],
  persist = true,
): Promise<void> {
  const col = await getCollection("applicants");
  const keep = new Set<number>();
  rows.forEach((cells, i) => {
    const rowNumber = i + 2;
    keep.add(rowNumber);
    const doc = { rowNumber, cells: cloneRows([cells])[0]! };
    const existing = col.findOne({ rowNumber } as never);
    if (existing) col.update({ ...existing, ...doc } as never);
    else col.insert(doc as never);
  });
  for (const d of col.find() as { rowNumber?: number }[]) {
    if (d.rowNumber !== undefined && !keep.has(d.rowNumber)) {
      col.findAndRemove({ rowNumber: d.rowNumber } as never);
    }
  }
  await upsertSyncMeta("registration", headers ? { headers: [...headers] } : {});
  if (persist) await saveDb();
}

function enrollmentId(round: string, rowNumber: number): string {
  return `${round} ${rowNumber}`;
}

/** Round-table data (header + rows) from DB (null when never synced). */
export async function getDbRound(round: string): Promise<DbSheetData | null> {
  const meta = await getSyncMeta(`round:${round}`);
  if (!meta) return null;
  const col = await getCollection("enrollments");
  const docs = (col.find() as { id?: string; rowNumber?: number; cells?: string[] }[])
    .filter((d) => String(d.id ?? "").startsWith(`${round} `))
    .sort((a, b) => (a.rowNumber ?? 0) - (b.rowNumber ?? 0));
  return {
    headers: Array.isArray(meta.headers) ? (meta.headers as string[]) : [],
    rows: docs.map((d) => cloneRows([d.cells ?? []])[0]!),
  };
}

/** Persist a full round tab (header row + data rows) and prune stale rows. */
export async function saveDbRound(
  round: string,
  allRows: string[][],
  persist = true,
): Promise<void> {
  const col = await getCollection("enrollments");
  const headers = allRows[0] ? [...allRows[0]] : [];
  const dataRows = allRows.slice(1);
  const keep = new Set<string>();
  dataRows.forEach((cells, i) => {
    const rowNumber = i + 2;
    const id = enrollmentId(round, rowNumber);
    keep.add(id);
    const doc = { id, round, rowNumber, cells: cloneRows([cells])[0]! };
    const existing = col.findOne({ id } as never);
    if (existing) col.update({ ...existing, ...doc } as never);
    else col.insert(doc as never);
  });
  for (const d of col.find() as { id?: string }[]) {
    if (String(d.id ?? "").startsWith(`${round} `) && d.id && !keep.has(d.id)) {
      col.findAndRemove({ id: d.id } as never);
    }
  }
  await upsertSyncMeta(`round:${round}`, { headers });
  if (persist) await saveDb();
}

/** Remove a round's rows + metadata from the DB. */
export async function deleteDbRound(round: string): Promise<void> {
  const col = await getCollection("enrollments");
  for (const d of col.find() as { id?: string }[]) {
    if (String(d.id ?? "").startsWith(`${round} `) && d.id) {
      col.findAndRemove({ id: d.id } as never);
    }
  }
  const meta = await getCollection("sync_metadata");
  meta.findAndRemove({ key: `round:${round}` } as never);
  await saveDb();
}

/** Round names known to the DB (synced at least once). */
export async function listDbRounds(): Promise<string[]> {
  const col = await getCollection("sync_metadata");
  return (col.find() as { key?: string }[])
    .map((d) => String(d.key ?? ""))
    .filter((k) => k.startsWith("round:"))
    .map((k) => k.slice("round:".length));
}

/** Headers-only update for registration metadata (never touches applicant rows). */
export async function saveDbRegistrationHeaders(headers: string[], persist = true): Promise<void> {
  await upsertSyncMeta("registration", { headers: [...headers] });
  if (persist) await saveDb();
}

/** Upsert a course config doc into the DB (course_configs collection). */
export async function upsertCourseConfigInDb(
  config: Record<string, unknown>,
  persist = true,
): Promise<void> {
  const col = await getCollection("course_configs");
  const existing = col.findOne({ course: config.course } as never);
  if (existing) col.update({ ...existing, ...config } as never);
  else col.insert(config as never);
  if (persist) await saveDb();
}
