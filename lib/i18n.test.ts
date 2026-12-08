import { describe, expect, it } from "vitest";
import { t, normalizeLocale, isRtlLocale, LOCALE_COOKIE } from "@/lib/i18n";

describe("i18n", () => {
  it("normalizes supported locales", () => {
    expect(normalizeLocale("ar")).toBe("ar");
    expect(normalizeLocale("en")).toBe("en");
    expect(normalizeLocale("fr")).toBe("en");
    expect(normalizeLocale(undefined)).toBe("en");
  });

  it("reports rtl locales", () => {
    expect(isRtlLocale("ar")).toBe(true);
    expect(isRtlLocale("en")).toBe(false);
  });

  it("returns translated strings with english fallback", () => {
    expect(t("ar", "nav.dashboard")).toBe("لوحة التحكم");
    expect(t("en", "nav.dashboard")).toBe("Dashboard");
    expect(t("ar", "missing.key")).toBe("missing.key");
  });

  it("exposes locale cookie name", () => {
    expect(LOCALE_COOKIE).toBe("iti_locale");
  });
});
