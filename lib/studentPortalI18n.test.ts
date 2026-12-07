import { describe, expect, it } from "vitest";
import { detectLocale, dirForLocale, t } from "@/lib/studentPortalI18n";

describe("student portal i18n — Arabic + RTL", () => {
  it("dir rtl for ar, ltr for en", () => {
    expect(dirForLocale("ar")).toBe("rtl");
    expect(dirForLocale("en")).toBe("ltr");
  });

  it("Arabic labels for key UI", () => {
    expect(t("ar", "login")).toBe("تسجيل الدخول");
    expect(t("ar", "nationalId")).toBe("الرقم القومي");
    expect(t("ar", "results")).toBe("النتائج");
    expect(t("ar", "grades")).toBe("الدرجات");
    expect(t("en", "login")).toBe("Login");
    expect(t("ar", "appointmentDates")).toBeTruthy();
    expect(t("ar", "appointmentDates")).not.toBe(t("en", "appointmentDates"));
  });

  it("all keys exist in both locales", () => {
    const keys = ["login", "logout", "nationalId", "phone", "status", "results", "grades", "appointmentDates", "applications", "enrollments", "course", "university", "faculty", "notRecorded", "pass", "fail", "disqualified", "active", "excused", "notPresent", "present"];
    for (const k of keys) {
      expect(t("ar", k), `ar ${k}`).toBeTruthy();
      expect(t("en", k), `en ${k}`).toBeTruthy();
    }
  });

  it("detectLocale prefers ar / ar-* / en; default en", () => {
    expect(detectLocale("ar")).toBe("ar");
    expect(detectLocale("ar-EG")).toBe("ar");
    expect(detectLocale("en-US")).toBe("en");
    expect(detectLocale(undefined)).toBe("en");
    expect(detectLocale("fr")).toBe("en");
  });
});
