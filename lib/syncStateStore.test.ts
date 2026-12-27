import { describe, it, expect } from "vitest";
import { sanitizeSyncError, syncStateId } from "@/lib/syncStateStore";

describe("sync state helpers", () => {
  it("builds stable ids", () => {
    expect(syncStateId("push", "SystemUsers")).toBe("push:SystemUsers");
    expect(syncStateId("pull", "Courses")).toBe("pull:Courses");
  });

  it("sanitizes errors", () => {
    expect(sanitizeSyncError(undefined)).toBeUndefined();
    expect(sanitizeSyncError(new Error("boom"))).toBe("boom");
    expect(sanitizeSyncError("x".repeat(500))).toHaveLength(200);
  });
});
