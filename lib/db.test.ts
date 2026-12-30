import { describe, expect, it, beforeAll, afterAll } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  getDb,
  closeDb,
  saveDb,
  getCollection,
  collectionNames,
  saveDbRegistration,
  getDbRegistration,
  saveDbRound,
  getDbRound,
} from "./db";

/**
 * TDD tests for lib/db.ts — LokiJS embedded database + persistence.
 *
 * All accessors are async. Uses ONE temporary JSON file for the whole suite;
 * the real ./data/iti.db.json is never touched.
 */

describe("lib/db", () => {
  const dir = mkdtempSync(join(tmpdir(), "iti-db-suite-"));
  const testDbPath = join(dir, "iti.db.json");

  beforeAll(async () => {
    await closeDb(testDbPath);
  });

  afterAll(async () => {
    await closeDb(testDbPath);
    rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  });

  it("exports collectionNames matching all planned tables", () => {
    expect(collectionNames).toContain("users");
    expect(collectionNames).toContain("applicants");
    expect(collectionNames).toContain("enrollments");
    expect(collectionNames).toContain("interview_assignments");
    expect(collectionNames).toContain("round_settings");
    expect(collectionNames).toContain("finalized_rounds");
    expect(collectionNames).toContain("activity_log");
    expect(collectionNames).toContain("quiz_definitions");
    expect(collectionNames).toContain("quiz_sections");
    expect(collectionNames).toContain("quiz_questions");
    expect(collectionNames).toContain("quiz_variants");
    expect(collectionNames).toContain("course_quizzes");
    expect(collectionNames).toContain("exam_attempts");
    expect(collectionNames).toContain("certificates");
    expect(collectionNames).toContain("sync_metadata");
  });

  it("exports a getDb function that returns a connected database", async () => {
    const db = await getDb(testDbPath);
    expect(db).toBeDefined();
    expect(typeof db.getCollection).toBe("function");
    expect(typeof db.addCollection).toBe("function");
    expect(typeof db.saveDatabase).toBe("function");
  });

  it("creates all collections on first getDb", async () => {
    const db = await getDb(testDbPath);
    expect(db).toBeDefined();

    for (const name of collectionNames) {
      const col = db.getCollection(name);
      expect(col).not.toBeNull();
      expect(col?.name).toBe(name);
    }
  });

  it("reuses the same connection for the same path (singleton)", async () => {
    const db1 = await getDb(testDbPath);
    const db2 = await getDb(testDbPath);
    expect(db1).toBe(db2);
  });

  it("inserts and reads a user document", async () => {
    const col = await getCollection("users", testDbPath);

    col.insert({
      email: "admin@iti.local",
      password_hash: "hash",
      role: "system_admin",
      name: "Admin",
    });

    const row = col.findOne({ email: "admin@iti.local" } as never);
    expect(row).toBeDefined();
    const rowObj = row as unknown as { email: string; role: string };
    expect(rowObj.email).toBe("admin@iti.local");
    expect(rowObj.role).toBe("system_admin");
  });

  it("enforces unique index on users.email", async () => {
    const db = await getDb(testDbPath);
    const col = db.getCollection("users")!;

    // First insert should succeed.
    col.insert({
      email: "unique@iti.local",
      password_hash: "hash",
      role: "admin",
      name: "Unique",
    });

    // Duplicate email should throw.
    expect(() =>
      col.insert({
        email: "unique@iti.local",
        password_hash: "hash2",
        role: "admin",
        name: "Duplicate",
      })
    ).toThrow();
  });

  it("supports upsert semantics via findOne + update", async () => {
    const db = await getDb(testDbPath);
    const col = db.getCollection("users")!;

    const existing = col.findOne({ email: "upsert@iti.local" });
    if (existing) {
      existing.name = "Updated";
      col.update(existing);
    } else {
      col.insert({
        email: "upsert@iti.local",
        password_hash: "hash",
        role: "admin",
        name: "New",
      });
    }

    const row = col.findOne({ email: "upsert@iti.local" });
    expect(row!.name).toBe("New");
  });

  it("persists data to disk via saveDb", async () => {
    const db = await getDb(testDbPath);
    const col = db.getCollection("users")!;

    col.insert({
      email: "persist@iti.local",
      password_hash: "hash",
      role: "admin",
      name: "Persister",
    });

    await saveDb(testDbPath);

    // The saved JSON file should exist and contain the inserted email.
    const fs = await import("node:fs");
    const content = fs.readFileSync(testDbPath, "utf-8");
    expect(content).toContain("persist@iti.local");
    expect(content).toContain("Persister");
  });

  it("find and findOne queries work on non-indexed fields", async () => {
    const db = await getDb(testDbPath);
    const col = db.getCollection("users")!;

    col.insert({
      email: "query@iti.local",
      password_hash: "hash",
      role: "instructor",
      name: "Query User",
    });

    const found = col.find({ role: "instructor" } as never);
    expect(found.length).toBeGreaterThan(0);
    expect(found.some((r) => (r as { email: string }).email === "query@iti.local")).toBe(true);

    const one = col.findOne({ email: "query@iti.local" } as never);
    expect(one).toBeDefined();
    const oneObj = one as { role: string };
    expect(oneObj.role).toBe("instructor");
  });

  it("preserves a corrupt DB file instead of silently overwriting it", async () => {
    const fs = await import("node:fs");
    const corruptDir = mkdtempSync(join(tmpdir(), "iti-db-corrupt-"));
    const corruptPath = join(corruptDir, "iti.db.json");
    fs.writeFileSync(corruptPath, "{ not valid lokijs json", "utf-8");

    try {
      const db = await getDb(corruptPath);
      expect(db).toBeDefined();

      // The corrupt file must be renamed aside (never left in place to be
      // clobbered by the next save) and its content kept intact.
      expect(fs.existsSync(corruptPath)).toBe(false);
      const preserved = fs
        .readdirSync(corruptDir)
        .filter((f) => f.startsWith("iti.db.json.corrupt-"));
      expect(preserved.length).toBe(1);
      const content = fs.readFileSync(join(corruptDir, preserved[0]!), "utf-8");
      expect(content).toContain("{ not valid lokijs json");

      await closeDb(corruptPath);
    } finally {
      rmSync(corruptDir, { recursive: true, force: true, maxRetries: 3 });
    }
  });

  it("preserves a valid-JSON wrong-shape DB file (Loki loadJSON would silently load empty)", async () => {
    const fs = await import("node:fs");
    const corruptDir = mkdtempSync(join(tmpdir(), "iti-db-wrongshape-"));
    const corruptPath = join(corruptDir, "iti.db.json");
    fs.writeFileSync(corruptPath, JSON.stringify({ hello: "world" }), "utf-8");

    try {
      const db = await getDb(corruptPath);
      expect(db).toBeDefined();
      // Fresh collections are registered on the new empty DB.
      expect(db.getCollection("users")).not.toBeNull();

      expect(fs.existsSync(corruptPath)).toBe(false);
      const preserved = fs
        .readdirSync(corruptDir)
        .filter((f) => f.startsWith("iti.db.json.corrupt-"));
      expect(preserved.length).toBe(1);
      const content = fs.readFileSync(join(corruptDir, preserved[0]!), "utf-8");
      expect(content).toContain('"hello"');

      await closeDb(corruptPath);
    } finally {
      rmSync(corruptDir, { recursive: true, force: true, maxRetries: 3 });
    }
  });

  it("saveDbRegistration and saveDbRound overwrite existing cells and avoid NUL in enrollment IDs", async () => {
    const regDir = mkdtempSync(join(tmpdir(), "iti-db-overwrite-"));
    const regPath = join(regDir, "iti.db.json");
    const prevDbPath = process.env.DB_PATH;
    process.env.DB_PATH = regPath;
    try {
      await closeDb(regPath);
      await saveDbRegistration(["Name", "Status"], [["Alice", "Pending"]], true);
      await saveDbRegistration(["Name", "Status"], [["Alice", "Approved"]], true);
      const reg = await getDbRegistration();
      expect(reg?.rows).toEqual([["Alice", "Approved"]]);

      await saveDbRound("Python R1", [["Name", "Quiz"], ["Alice", "10"]], true);
      await saveDbRound("Python R1", [["Name", "Quiz"], ["Alice", "25"]], true);
      const round = await getDbRound("Python R1");
      expect(round?.rows).toEqual([["Alice", "25"]]);

      const col = await getCollection("enrollments", regPath);
      const docs = col.find() as { id?: string }[];
      expect(docs.length).toBeGreaterThan(0);
      for (const doc of docs) {
        expect(String(doc.id ?? "")).not.toContain("\x00");
      }
      await closeDb(regPath);
    } finally {
      if (prevDbPath === undefined) delete process.env.DB_PATH;
      else process.env.DB_PATH = prevDbPath;
      rmSync(regDir, { recursive: true, force: true, maxRetries: 3 });
    }
  });
});
