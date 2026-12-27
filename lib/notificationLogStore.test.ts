import { describe, it, expect } from "vitest";
import { maskRecipient } from "@/lib/notificationLogStore";

describe("maskRecipient", () => {
  it("masks emails keeping first char + domain", () => {
    expect(maskRecipient("sara@example.com")).toBe("s***@example.com");
  });

  it("masks phones keeping last 2 digits", () => {
    expect(maskRecipient("+20 100 123 4567")).toBe("***67");
    expect(maskRecipient("01001234567")).toBe("***67");
  });

  it("never echoes the raw value", () => {
    expect(maskRecipient("01001234567")).not.toContain("0100");
    expect(maskRecipient("")).toBe("");
  });
});
