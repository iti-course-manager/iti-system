import { describe, expect, it } from "vitest";
import { flagChipVariant, validateTaskIntegrityFlag } from "./taskIntegrity";

describe("validateTaskIntegrityFlag", () => {
  it("accepts empty string", () => {
    expect(validateTaskIntegrityFlag("")).toEqual({ valid: true, value: "" });
  });

  it("accepts ai", () => {
    expect(validateTaskIntegrityFlag("ai")).toEqual({ valid: true, value: "ai" });
  });

  it("accepts copied", () => {
    expect(validateTaskIntegrityFlag("copied")).toEqual({ valid: true, value: "copied" });
  });

  it("rejects unknown value", () => {
    expect(validateTaskIntegrityFlag("plagiarised")).toEqual({ valid: false });
  });

  it("rejects null", () => {
    expect(validateTaskIntegrityFlag(null)).toEqual({ valid: false });
  });
});

describe("flagChipVariant", () => {
  it("returns amber for ai", () => {
    expect(flagChipVariant("ai")).toBe("amber");
  });

  it("returns red for copied", () => {
    expect(flagChipVariant("copied")).toBe("red");
  });

  it("returns neutral for empty", () => {
    expect(flagChipVariant("")).toBe("neutral");
  });
});
