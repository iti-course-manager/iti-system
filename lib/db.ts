/**
 * lib/db.ts — Embedded document database + persistence (P8 DB migration).
 *
 * Uses lokijs (pure JavaScript embedded database) — no native compilation,
 * no WebAssembly, works on any machine running Node. Data is persisted as a
 * JSON file on disk (`./data/iti.db.json` by default), backed up with
 * deployments.
 *
 * Local read/sync mirror of Google Sheets, which remains the live source of
 * truth for all mutations. The mirror is refreshed from Sheets via the admin
 * sync page or the 2:00 AM cron job; bulk DB→Sheets pushes are disabled.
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
 *   course_quizzes, exam_attempts, certificates, sync_metadata
 */

import Loki from "lokijs";
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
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
  sync_metadata: ["key"],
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
      db = new Loki(path, { autoload: false, autosave: false });
      db.loadJSON(serialized);
    } catch (error) {
      console.error("Failed to load DB file, starting empty in memory:", error);
      // Preserve the unreadable file instead of letting the next save
      // overwrite it with an empty database.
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
          writeFileSync(tmpPath, serialized, "utf-8");
          renameSync(tmpPath, path);
          return;
        } catch (error) {
          try { unlinkSync(tmpPath); } catch {}
          if (attempt === 2) throw error;
          await new Promise((r) => setTimeout(r, 50 * (attempt + 1)));
        }
      }
    });
  globalForSave.__itiDbSaveChain = next.catch(() => undefined);
  return next;
}

/**
 * Load a previously saved database file into memory. Idempotent: if the file
 * doesn't exist yet, starts with an empty database.
 */
export async function loadDb(dbPath?: string): Promise<void> {
  const path = resolveDbPath(dbPath);
  ensureDir(path);
  if (!existsSync(path)) return;
  const serialized = readFileSync(path, "utf-8");
  const db = new Loki(path, { autoload: false, autosave: false });
  db.loadJSON(serialized);
  for (const [name, unique] of Object.entries(COLLECTIONS)) {
    if (!db.getCollection(name)) {
      db.addCollection(name, { unique });
    }
  }
  setLokiRef(db, path);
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
