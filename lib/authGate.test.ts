import { describe, expect, it } from "vitest";
import { isSystemAdmin, canViewDataManager, canEditDataManager } from "@/lib/authGate";

describe("isSystemAdmin", () => {
  it("returns true for system_admin", () => {
    expect(isSystemAdmin("system_admin")).toBe(true);
  });

  it("returns false for admin", () => {
    expect(isSystemAdmin("admin")).toBe(false);
  });

  it("returns false for instructor", () => {
    expect(isSystemAdmin("instructor")).toBe(false);
  });

  it("returns false for coordinator", () => {
    expect(isSystemAdmin("coordinator")).toBe(false);
  });

  it("returns false for undefined", () => {
    expect(isSystemAdmin(undefined)).toBe(false);
  });
});

describe("canViewDataManager", () => {
  it("returns true only for system_admin", () => {
    expect(canViewDataManager("system_admin")).toBe(true);
    expect(canViewDataManager("admin")).toBe(false);
    expect(canViewDataManager("instructor")).toBe(false);
    expect(canViewDataManager("coordinator")).toBe(false);
    expect(canViewDataManager(undefined)).toBe(false);
  });
});

describe("canEditDataManager", () => {
  it("returns true only for system_admin", () => {
    expect(canEditDataManager("system_admin")).toBe(true);
    expect(canEditDataManager("admin")).toBe(false);
    expect(canEditDataManager("instructor")).toBe(false);
    expect(canEditDataManager("coordinator")).toBe(false);
    expect(canEditDataManager(undefined)).toBe(false);
  });
});
