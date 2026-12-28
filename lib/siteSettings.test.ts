import { describe, it, expect } from "vitest";
import {
  normalizeSiteSettings,
  parseSiteSettingsRow,
  serializeSiteSettingsRow,
} from "@/lib/siteSettings";

describe("site settings", () => {
  it("defaults admissions open and swaps inverted ages", () => {
    const s = normalizeSiteSettings({ defaultMinAge: 30, defaultMaxAge: 18 });
    expect(s.admissionsOpen).toBe(true);
    expect(s.defaultMinAge).toBe(18);
    expect(s.defaultMaxAge).toBe(30);
  });

  it("round-trips the singleton row", () => {
    const s = normalizeSiteSettings({
      branchNameEn: "ITI Port Said",
      announcementEn: "Applications open",
      admissionsOpen: false,
      defaultMinAge: 17,
      defaultMaxAge: 35,
      updatedAt: "2026-12-27T00:00:00.000Z",
      updatedBy: "system@iti.local",
    });
    expect(parseSiteSettingsRow(serializeSiteSettingsRow(s).map(String))).toEqual(s);
    expect(parseSiteSettingsRow(["other"])).toBeNull();
  });
});
