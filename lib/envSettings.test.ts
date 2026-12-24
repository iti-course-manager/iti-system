import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  HIDDEN_KEYS,
  maskPreview,
  parseEnvContent,
  serializeEnvUpdate,
  validateSettingsInput,
} from "@/lib/envSettings";

describe("parseEnvContent", () => {
  it("parses KEY=VALUE lines, stripping matching quotes", () => {
    const parsed = parseEnvContent('A=1\nB="hello world"\nC=\'x\'\n# comment\n\nD=');
    expect(parsed.get("A")).toBe("1");
    expect(parsed.get("B")).toBe("hello world");
    expect(parsed.get("C")).toBe("x");
    expect(parsed.get("D")).toBe("");
    expect(parsed.has("# comment")).toBe(false);
  });

  it("round-trips multiline double-quoted values", () => {
    const content = 'KEY="line1\nline2"\nOTHER=1\n';
    const parsed = parseEnvContent(content);
    expect(parsed.get("KEY")).toBe("line1\nline2");
    expect(parsed.get("OTHER")).toBe("1");
  });

  it("parses CRLF line endings cleanly", () => {
    const parsed = parseEnvContent("A=1\r\nB=\"two\"\r\n");
    expect(parsed.get("A")).toBe("1");
    expect(parsed.get("B")).toBe("two");
  });
});

describe("serializeEnvUpdate", () => {
  it("replaces only targeted lines, preserving everything else byte-identical", () => {
    const content = "# header\nA=1\nB=2\n";
    const out = serializeEnvUpdate(content, new Map([["B", "22"]]));
    expect(out).toBe("# header\nA=1\nB=22\n");
  });

  it("appends missing keys and refuses hidden keys", () => {
    const out = serializeEnvUpdate("A=1\n", new Map([["Z", "9"]]));
    expect(out).toBe("A=1\nZ=9\n");
    expect(() => serializeEnvUpdate("A=1\n", new Map([["ADMIN_PASSWORD", "x"]]))).toThrow();
  });

  it("quotes values containing spaces or hashes", () => {
    const out = serializeEnvUpdate("A=1\n", new Map([["A", "a b#c"]]));
    expect(out).toBe('A="a b#c"\n');
  });
});

describe("validateSettingsInput", () => {
  it("accepts valid sheet IDs, emails, URLs, and keys", () => {
    const result = validateSettingsInput({
      MAIN_SPREADSHEET_ID: "1AbC-_xYz0123456789012345678901234567890123",
      GOOGLE_CLIENT_EMAIL: "svc@proj.iam.gserviceaccount.com",
      NEXT_PUBLIC_BASE_URL: "http://localhost:3000",
    });
    expect(result.valid).toBe(true);
  });

  it("rejects bad values with per-field errors", () => {
    const result = validateSettingsInput({
      MAIN_SPREADSHEET_ID: "short",
      GOOGLE_CLIENT_EMAIL: "not-an-email",
      NEXT_PUBLIC_BASE_URL: "ftp://x",
    });
    expect(result.valid).toBe(false);
    if (result.valid) throw new Error("expected invalid");
    expect(result.errors.MAIN_SPREADSHEET_ID).toMatch(/sheet/i);
    expect(result.errors.GOOGLE_CLIENT_EMAIL).toMatch(/email/i);
    expect(result.errors.NEXT_PUBLIC_BASE_URL).toMatch(/url/i);
  });

  it("rejects hidden keys outright", () => {
    const result = validateSettingsInput({ ADMIN_PASSWORD: "x" });
    expect(result.valid).toBe(false);
  });
});

describe("maskPreview / HIDDEN_KEYS", () => {
  it("masks everything but the last 4 chars", () => {
    expect(maskPreview("gsk_abcdef")).toBe("••••••cdef");
    expect(maskPreview("ab")).toBe("••••");
  });

  it("hides credentials and private material", () => {
    for (const key of [
      "GOOGLE_PRIVATE_KEY",
      "NEXTAUTH_SECRET",
      "ADMIN_EMAIL",
      "ADMIN_PASSWORD",
      "COORDINATOR_EMAIL",
      "COORDINATOR_PASSWORD",
      "SMTP_PASSWORD",
    ]) {
      expect(HIDDEN_KEYS.has(key)).toBe(true);
    }
  });
});
