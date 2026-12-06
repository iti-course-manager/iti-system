import { describe, expect, it } from "vitest";
import { buildSyncUpdateEvent, hasNoPii, isClassroomSyncUpdate, parseSyncEvent, SYNC_UPDATE_SCOPE } from "@/lib/sseSync";

describe("sync-update scope + event shape", () => {
  it("buildSyncUpdateEvent tags scope=sync-update, no PII", () => {
    const e = buildSyncUpdateEvent("R1", 3, { attendance: {}, tasks: {} });
    expect(e.scope).toBe(SYNC_UPDATE_SCOPE);
    expect(e).toMatchObject({ roundName: "R1", rowNumber: 3 });
    expect(hasNoPii(e)).toBe(true);
  });

  it("parseSyncEvent safe-parses or null", () => {
    expect(parseSyncEvent('{"roundName":"R1","rowNumber":2,"data":{}}')).toMatchObject({ roundName: "R1" });
    expect(parseSyncEvent("not json")).toBeNull();
    expect(parseSyncEvent("123")).toBeNull();
    expect(parseSyncEvent("null")).toBeNull();
  });
});

describe("isClassroomSyncUpdate", () => {
  const base = buildSyncUpdateEvent("R1", 2, { attendance: {} });

  it("accepts matching round + valid row + data", () => {
    expect(isClassroomSyncUpdate(base, "R1")).toBe(true);
    expect(isClassroomSyncUpdate({ ...base, scope: undefined }, "R1")).toBe(true); // back-compat
  });

  it("rejects ping, wrong scope, wrong round, bad row, missing data", () => {
    expect(isClassroomSyncUpdate({ ping: true }, "R1")).toBe(false);
    expect(isClassroomSyncUpdate({ ...base, scope: "dashboard-update" }, "R1")).toBe(false);
    expect(isClassroomSyncUpdate(base, "R2")).toBe(false);
    expect(isClassroomSyncUpdate({ ...base, rowNumber: 0 }, "R1")).toBe(false);
    expect(isClassroomSyncUpdate({ ...base, rowNumber: 1.5 }, "R1")).toBe(false);
    expect(isClassroomSyncUpdate({ ...base, data: null }, "R1")).toBe(false);
    expect(isClassroomSyncUpdate(null, "R1")).toBe(false);
  });

  it("skips cells with a pending local save", () => {
    expect(isClassroomSyncUpdate(base, "R1", { pendingRowNumbers: new Set([2]) })).toBe(false);
    expect(isClassroomSyncUpdate(base, "R1", { pendingRowNumbers: new Set([9]) })).toBe(true);
  });

  it("hasNoPii rejects phone/email/nationalId", () => {
    expect(hasNoPii(buildSyncUpdateEvent("R1", 1, { phone: "x" }))).toBe(false);
    expect(hasNoPii(buildSyncUpdateEvent("R1", 1, { email: "x" }))).toBe(false);
    expect(hasNoPii(buildSyncUpdateEvent("R1", 1, { nationalId: "x" }))).toBe(false);
    expect(hasNoPii(buildSyncUpdateEvent("R1", 1, { attendance: {} }))).toBe(true);
  });
});
