import { describe, expect, it } from "vitest";
import { homeForRole, isRestrictedForCoordinatorOrInstructor, matchesPublicPath } from "./routePolicy";

describe("routePolicy", () => {
  it("matches public paths by exact or prefix", () => {
    expect(matchesPublicPath("/login")).toBe(true);
    expect(matchesPublicPath("/reset-password/token")).toBe(true);
    expect(matchesPublicPath("/api/cron/sync")).toBe(true);
    expect(matchesPublicPath("/exam-kiosk")).toBe(true);
    expect(matchesPublicPath("/student-portal")).toBe(true);
    expect(matchesPublicPath("/admin")).toBe(false);
    expect(matchesPublicPath("/api/notifications")).toBe(false);
    expect(matchesPublicPath("/db-sync")).toBe(false);
  });

  it("restricts coordinator/instructor from admin/data routes", () => {
    expect(isRestrictedForCoordinatorOrInstructor("/admin")).toBe(true);
    expect(isRestrictedForCoordinatorOrInstructor("/admin/users")).toBe(true);
    expect(isRestrictedForCoordinatorOrInstructor("/db-sync")).toBe(true);
    expect(isRestrictedForCoordinatorOrInstructor("/interviews/schedule")).toBe(true);
    expect(isRestrictedForCoordinatorOrInstructor("/interviews")).toBe(false);
    expect(isRestrictedForCoordinatorOrInstructor("/chat")).toBe(false);
  });

  it("maps homes by role", () => {
    expect(homeForRole("system_admin")).toBe("/admin");
    expect(homeForRole("admin")).toBe("/admin");
    expect(homeForRole("instructor")).toBe("/instructor");
    expect(homeForRole("coordinator")).toBe("/coordinator");
    expect(homeForRole(undefined)).toBe("/coordinator");
  });
});
