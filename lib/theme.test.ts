import { describe, expect, it } from "vitest";
import {
  DEFAULT_THEME,
  getThemeFromLocalStorage,
  normalizeTheme,
  resolveTheme,
  saveThemeToLocalStorage,
  THEME_STORAGE_KEY,
} from "@/lib/theme";

function fakeStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    dump: () => Object.fromEntries(map),
  };
}

describe("theme helpers", () => {
  it("normalizes unknown values to the system default", () => {
    expect(DEFAULT_THEME).toBe("system");
    expect(normalizeTheme("light")).toBe("light");
    expect(normalizeTheme("dark")).toBe("dark");
    expect(normalizeTheme("system")).toBe("system");
    expect(normalizeTheme("blue")).toBe("system");
    expect(normalizeTheme(null)).toBe("system");
  });

  it("reads and writes the iti-theme key", () => {
    expect(THEME_STORAGE_KEY).toBe("iti-theme");
    const storage = fakeStorage({ "iti-theme": "dark" });
    expect(getThemeFromLocalStorage(storage)).toBe("dark");
    saveThemeToLocalStorage("light", storage);
    expect(storage.dump()["iti-theme"]).toBe("light");
  });

  it("is SSR-safe (no storage -> system, no throw)", () => {
    expect(getThemeFromLocalStorage(null)).toBe("system");
    expect(getThemeFromLocalStorage(undefined)).toBe("system");
    expect(() => saveThemeToLocalStorage("dark", null)).not.toThrow();
  });

  it("survives storage that throws", () => {
    const throwing = {
      getItem: () => { throw new Error("blocked"); },
      setItem: () => { throw new Error("blocked"); },
    };
    expect(getThemeFromLocalStorage(throwing)).toBe("system");
    expect(() => saveThemeToLocalStorage("dark", throwing)).not.toThrow();
  });

  it("resolves system against the OS preference", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
  });
});
