import { describe, it, expect } from "vitest";
import {
  ALL_PERMISSION_KEYS,
  DEFAULT_ROLE_PERMISSIONS,
  hasPermission,
  isPermissionKey,
  normalizePermissionKeys,
  resolveEffectivePermissions,
} from "@/lib/permissions";

describe("permission catalog", () => {
  it("has unique keys and defaults for built-in roles", () => {
    expect(new Set(ALL_PERMISSION_KEYS).size).toBe(ALL_PERMISSION_KEYS.length);
    expect(isPermissionKey("view_reports")).toBe(true);
    expect(isPermissionKey("bogus")).toBe(false);
    expect(DEFAULT_ROLE_PERMISSIONS.system_admin).toEqual(ALL_PERMISSION_KEYS);
  });

  it("normalizes unknown/duplicate keys", () => {
    expect(normalizePermissionKeys(["view_reports", "bogus", "view_reports", 42])).toEqual(["view_reports"]);
    expect(normalizePermissionKeys(null)).toEqual([]);
  });
});

describe("resolveEffectivePermissions", () => {
  it("system_admin always has everything", () => {
    expect(resolveEffectivePermissions({ role: "system_admin" })).toEqual(ALL_PERMISSION_KEYS);
    expect(hasPermission({ role: "system_admin" }, "manage_roles")).toBe(true);
  });

  it("admin has all except manage_roles by default", () => {
    const perms = resolveEffectivePermissions({ role: "admin" });
    expect(perms).toContain("export_all_reports");
    expect(perms).not.toContain("manage_roles");
  });

  it("custom grants are additive and never remove base access", () => {
    const perms = resolveEffectivePermissions({
      role: "instructor",
      customPermissions: ["export_all_reports", "bogus"],
    });
    expect(perms).toContain("view_dashboard");
    expect(perms).toContain("manage_classroom");
    expect(perms).toContain("export_all_reports");
    expect(perms).not.toContain("manage_roles");
  });

  it("unknown role gets nothing", () => {
    expect(resolveEffectivePermissions({ role: "student" })).toEqual([]);
    expect(hasPermission({ role: "student" }, "view_dashboard")).toBe(false);
    expect(hasPermission(null, "view_dashboard")).toBe(false);
  });

  it("session snapshot grants apply for legacy sessions without DB custom perms", () => {
    expect(hasPermission({ role: "instructor", permissions: ["decide_appeals"] }, "decide_appeals")).toBe(true);
  });

  it("does not widen via stale sessionPermissions when customPermissions is supplied", () => {
    expect(
      resolveEffectivePermissions({
        role: "instructor",
        customPermissions: [],
        sessionPermissions: ["decide_appeals", "manage_roles"],
      }),
    ).not.toContain("decide_appeals");
    expect(
      hasPermission(
        {
          role: "instructor",
          customPermissions: [],
          permissions: ["manage_roles", "export_all_reports"],
        },
        "export_all_reports",
      ),
    ).toBe(false);
  });
});
