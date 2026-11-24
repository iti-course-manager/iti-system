import { describe, expect, it } from "vitest";
import {
  appearanceCells,
  DEFAULT_ACCENT,
  DEFAULT_APPEARANCE,
  parseAppearancePrefs,
  validateAppearancePrefs,
} from "@/lib/appearance";

describe("parseAppearancePrefs", () => {
  it("defaults blanks to dark/true/ITI red", () => {
    expect(parseAppearancePrefs({})).toEqual(DEFAULT_APPEARANCE);
    expect(parseAppearancePrefs({ theme: "", animations: "", accent: "" })).toEqual(DEFAULT_APPEARANCE);
  });

  it("parses valid preference cells", () => {
    expect(parseAppearancePrefs({ theme: "light", animations: "FALSE", accent: "#2563eb" })).toEqual({
      theme: "light",
      animationsEnabled: false,
      accentColor: "#2563eb",
    });
  });

  it("falls back per-field on garbage", () => {
    expect(parseAppearancePrefs({ theme: "neon", animations: "maybe", accent: "red" })).toEqual({
      theme: "dark",
      animationsEnabled: false,
      accentColor: DEFAULT_ACCENT,
    });
  });
});

describe("validateAppearancePrefs", () => {
  it("accepts a full valid payload", () => {
    const result = validateAppearancePrefs({ theme: "light", animationsEnabled: false, accentColor: "#16a34a" });
    expect(result.valid).toBe(true);
  });

  it("rejects bad theme, flag, and accent", () => {
    expect(validateAppearancePrefs({ theme: "neon", animationsEnabled: true, accentColor: "#E30613" }).valid).toBe(false);
    expect(validateAppearancePrefs({ theme: "dark", animationsEnabled: "yes", accentColor: "#E30613" }).valid).toBe(false);
    expect(validateAppearancePrefs({ theme: "dark", animationsEnabled: true, accentColor: "red" }).valid).toBe(false);
    expect(validateAppearancePrefs(null).valid).toBe(false);
  });
});

describe("appearanceCells", () => {
  it("serializes K/M/L sheet cells", () => {
    expect(appearanceCells({ theme: "light", animationsEnabled: false, accentColor: "#000000" })).toEqual([
      "light",
      "FALSE",
      "#000000",
    ]);
  });
});
