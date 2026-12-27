import { describe, it, expect } from "vitest";
import {
  activeOnly,
  isSoftDeleted,
  restoreSoftDeleted,
  softDelete,
  softDeletedOnly,
  stampCreated,
  stampUpdated,
  type SoftDeletable,
} from "@/lib/softDelete";

const now = "2026-12-27T00:00:00.000Z";

describe("softDelete helpers", () => {
  it("detects deleted docs", () => {
    expect(isSoftDeleted({ deletedAt: now })).toBe(true);
    expect(isSoftDeleted({ deletedAt: "" })).toBe(false);
    expect(isSoftDeleted({ deletedAt: null })).toBe(false);
    expect(isSoftDeleted({})).toBe(false);
    expect(isSoftDeleted(null)).toBe(false);
  });

  it("filters active vs deleted", () => {
    const docs: Array<{ id: string } & SoftDeletable> = [
      { id: "a" },
      { id: "b", deletedAt: now },
      { id: "c", deletedAt: null },
    ];
    expect(activeOnly(docs).map((d) => d.id)).toEqual(["a", "c"]);
    expect(softDeletedOnly(docs).map((d) => d.id)).toEqual(["b"]);
  });

  it("stamps created without overwriting, and updated always", () => {
    expect(stampCreated({ createdAt: "2026-01-01T00:00:00.000Z" }, now)).toMatchObject({
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: now,
    });
    expect(stampCreated({}, now)).toMatchObject({ createdAt: now, updatedAt: now });
    expect(stampUpdated({ updatedAt: "x" }, now)).toMatchObject({ updatedAt: now });
  });

  it("soft-deletes and restores immutably", () => {
    const doc = { id: "a", updatedAt: "" };
    const deleted = softDelete(doc, now);
    expect(deleted).toMatchObject({ deletedAt: now, updatedAt: now });
    expect(doc).toMatchObject({ updatedAt: "" });
    expect(restoreSoftDeleted(deleted, now)).toMatchObject({ deletedAt: null, updatedAt: now });
  });
});
